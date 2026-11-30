const express = require("express");
const request = require("supertest");
const jwt = require("jsonwebtoken");

jest.mock("../models/MCQQuestion", () => ({
  find: jest.fn(),
  findOne: jest.fn(),
  distinct: jest.fn(),
  countDocuments: jest.fn(),
}));

jest.mock("../models/User", () => ({
  findById: jest.fn(),
}));

const MCQQuestion = require("../models/MCQQuestion");
const User = require("../models/User");
const mcqRoutes = require("../routes/mcqRoutes");

const SECRET = "mcq-test-secret";

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/mcq", mcqRoutes);
  return app;
}

describe("MCQ Routes (routes/mcqRoutes.js)", () => {
  let app;

  beforeEach(() => {
    process.env.JWT_SECRET = SECRET;
    app = buildApp();
    jest.clearAllMocks();
  });

  test("GET /api/mcq/meta/categories returns category counts", async () => {
    MCQQuestion.distinct.mockResolvedValue(["Arrays", "Trees"]);
    MCQQuestion.countDocuments
      .mockResolvedValueOnce(5)
      .mockResolvedValueOnce(4);

    const res = await request(app).get("/api/mcq/meta/categories");

    expect(res.status).toBe(200);
    expect(res.body.categories).toEqual({ Arrays: 5, Trees: 4 });
  });

  test("GET /api/mcq/category/:category filters by category", async () => {
    MCQQuestion.find.mockReturnValue({
      select: jest.fn().mockResolvedValue([{ questionId: 1, category: "Arrays" }]),
    });

    const res = await request(app).get("/api/mcq/category/Arrays");
    expect(res.status).toBe(200);
    expect(MCQQuestion.find).toHaveBeenCalledWith({ category: "Arrays" });
    expect(res.body.data).toHaveLength(1);
  });

  test("POST /submit-answer/:questionId scores correct answer and updates mcqAttempted & mcqSolved", async () => {
    const userDoc = {
      mcqAttempted: [],
      mcqSolved: [],
      save: jest.fn().mockResolvedValue(true),
    };
    User.findById.mockResolvedValue(userDoc);
    MCQQuestion.findOne.mockResolvedValue({
      questionId: 7,
      correctAnswerIndex: 1,
      explanation: "Binary search takes O(log n).",
      options: [{ text: "O(n)" }, { text: "O(log n)" }],
    });

    const token = jwt.sign({ id: "u1" }, SECRET);
    const res = await request(app)
      .post("/api/mcq/submit-answer/7")
      .set("Authorization", `Bearer ${token}`)
      .send({ selectedAnswerIndex: 1 });

    expect(res.status).toBe(200);
    expect(res.body.isCorrect).toBe(true);
    expect(res.body.correctAnswer).toBe("O(log n)");
    expect(userDoc.mcqAttempted).toEqual([7]);
    expect(userDoc.mcqSolved).toEqual([7]);
    expect(userDoc.save).toHaveBeenCalled();
  });

  test("POST /submit-answer/:questionId records wrong answer in mcqAttempted only (no duplicate)", async () => {
    const userDoc = {
      mcqAttempted: [7],
      mcqSolved: [],
      save: jest.fn().mockResolvedValue(true),
    };
    User.findById.mockResolvedValue(userDoc);
    MCQQuestion.findOne.mockResolvedValue({
      questionId: 7,
      correctAnswerIndex: 1,
      explanation: "Binary search takes O(log n).",
      options: [{ text: "O(n)" }, { text: "O(log n)" }],
    });

    const token = jwt.sign({ id: "u1" }, SECRET);
    const res = await request(app)
      .post("/api/mcq/submit-answer/7")
      .set("Authorization", `Bearer ${token}`)
      .send({ selectedAnswerIndex: 0 });

    expect(res.status).toBe(200);
    expect(res.body.isCorrect).toBe(false);
    expect(userDoc.mcqAttempted).toEqual([7]);
    expect(userDoc.mcqSolved).toEqual([]);
  });

  test("POST /submit-answer/:questionId returns 404 when question is not found", async () => {
    MCQQuestion.findOne.mockResolvedValue(null);
    const token = jwt.sign({ id: "u1" }, SECRET);

    const res = await request(app)
      .post("/api/mcq/submit-answer/999")
      .set("Authorization", `Bearer ${token}`)
      .send({ selectedAnswerIndex: 0 });

    expect(res.status).toBe(404);
  });
});
