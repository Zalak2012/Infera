const express = require("express");
const request = require("supertest");
const jwt = require("jsonwebtoken");

jest.mock("../models/User", () => ({
  findById: jest.fn(),
  findByIdAndUpdate: jest.fn().mockResolvedValue({}),
}));

jest.mock("../models/InterviewQuestion", () => ({
  countDocuments: jest.fn().mockResolvedValue(0),
  find: jest.fn(),
}));

jest.mock("../models/DSAQuestion", () => ({
  countDocuments: jest.fn().mockResolvedValue(0),
  find: jest.fn(),
}));

jest.mock("../models/MCQQuestion", () => ({
  countDocuments: jest.fn().mockResolvedValue(0),
  find: jest.fn(),
  findOne: jest.fn(),
}));

jest.mock("../models/SRSCard", () => ({
  find: jest.fn().mockResolvedValue([]),
  countDocuments: jest.fn().mockResolvedValue(0),
}));

const User = require("../models/User");
const InterviewQuestion = require("../models/InterviewQuestion");
const DSAQuestion = require("../models/DSAQuestion");
const MCQQuestion = require("../models/MCQQuestion");

const profileRoutes = require("../routes/profileRoutes");
const mcqRoutes = require("../routes/mcqRoutes");
const questionRoutes = require("../routes/questionRoutes");
const dsaRoutes = require("../routes/dsaRoutes");
const srsRoutes = require("../routes/srs");

const SECRET = "protected-route-secret";

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/profile", profileRoutes);
  app.use("/api/mcq", mcqRoutes);
  app.use("/api/questions", questionRoutes);
  app.use("/api/dsa", dsaRoutes);
  app.use("/api/srs", srsRoutes);
  return app;
}

describe("Protected Routes Authorization & Privacy", () => {
  let app;

  beforeEach(() => {
    process.env.JWT_SECRET = SECRET;
    app = buildApp();
    jest.clearAllMocks();
  });

  test.each([
    ["get", "/api/profile"],
    ["post", "/api/mcq/submit-answer/1"],
    ["post", "/api/questions/seen/1"],
    ["post", "/api/dsa/seen/1"],
    ["post", "/api/dsa/solved/1"],
    ["delete", "/api/dsa/solved/1"],
    ["post", "/api/srs/create-card"],
    ["get", "/api/srs/due-cards"],
    ["get", "/api/srs/stats"],
  ])("%s %s rejects missing token with 401", async (method, path) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
  });

  test("rejects forged token signed with wrong secret on protected routes", async () => {
    const badToken = jwt.sign({ id: "u1" }, "supersecret");

    const profileRes = await request(app)
      .get("/api/profile")
      .set("Authorization", `Bearer ${badToken}`);
    expect(profileRes.status).toBe(401);

    const dsaRes = await request(app)
      .post("/api/dsa/solved/1")
      .set("Authorization", `Bearer ${badToken}`);
    expect(dsaRes.status).toBe(401);
  });

  test("valid token writes progress only for authenticated user", async () => {
    const validToken = jwt.sign({ id: "user-42" }, SECRET);

    const qRes = await request(app)
      .post("/api/questions/seen/7")
      .set("Authorization", `Bearer ${validToken}`);
    expect(qRes.status).toBe(200);
    expect(User.findByIdAndUpdate).toHaveBeenCalledWith("user-42", {
      $addToSet: { seenQuestions: 7 },
    });

    const dsaRes = await request(app)
      .post("/api/dsa/solved/3")
      .set("Authorization", `Bearer ${validToken}`);
    expect(dsaRes.status).toBe(200);
    expect(User.findByIdAndUpdate).toHaveBeenCalledWith("user-42", {
      $addToSet: { solvedDSA: 3, seenDSA: 3 },
    });
  });

  test("GET /api/profile excludes password field from User query and response", async () => {
    const selectMock = jest.fn().mockResolvedValue({
      _id: "user-42",
      name: "Aayushi",
      email: "aayu@example.com",
      createdAt: new Date("2026-10-15"),
      seenQuestions: [],
      seenDSA: [],
      solvedDSA: [],
      mcqAttempted: [],
      mcqSolved: [],
    });
    User.findById.mockReturnValue({ select: selectMock });
    InterviewQuestion.find.mockReturnValue({ select: jest.fn().mockResolvedValue([]) });
    DSAQuestion.find.mockReturnValue({ select: jest.fn().mockResolvedValue([]) });
    MCQQuestion.find.mockReturnValue({ select: jest.fn().mockResolvedValue([]) });

    const validToken = jwt.sign({ id: "user-42" }, SECRET);
    const res = await request(app)
      .get("/api/profile")
      .set("Authorization", `Bearer ${validToken}`);

    expect(res.status).toBe(200);
    expect(selectMock).toHaveBeenCalledWith("-password");
    expect(res.body.user.password).toBeUndefined();
  });
});
