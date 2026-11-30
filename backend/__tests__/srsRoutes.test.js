const express = require("express");
const request = require("supertest");
const jwt = require("jsonwebtoken");

jest.mock("../models/SRSCard", () => {
  const mockModel = jest.fn(function (data) {
    Object.assign(this, data);
    this.save = jest.fn().mockResolvedValue(this);
  });
  mockModel.findById = jest.fn();
  mockModel.findOne = jest.fn();
  mockModel.find = jest.fn();
  mockModel.countDocuments = jest.fn();
  return mockModel;
});

jest.mock("../models/User", () => ({
  findByIdAndUpdate: jest.fn().mockResolvedValue({}),
}));

jest.mock("../models/InterviewQuestion", () => ({
  findById: jest.fn(),
}));

const SRSCard = require("../models/SRSCard");
const InterviewQuestion = require("../models/InterviewQuestion");
const srsRoutes = require("../routes/srs");

const SECRET = "test-jwt-secret";

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/srs", srsRoutes);
  return app;
}

function makeToken(id) {
  return jwt.sign({ id }, SECRET, { expiresIn: "1h" });
}

function makeCard(overrides = {}) {
  return {
    _id: "card-1",
    userId: { toString: () => "owner-1" },
    questionId: "q-1",
    easinessFactor: 2.5,
    repetitions: 0,
    interval: 1,
    status: "new",
    suspended: false,
    reviews: [],
    save: jest.fn().mockResolvedValue(true),
    ...overrides,
  };
}

describe("SRS Routes (routes/srs.js)", () => {
  let app;

  beforeEach(() => {
    process.env.JWT_SECRET = SECRET;
    app = buildApp();
    jest.clearAllMocks();
    SRSCard.countDocuments.mockResolvedValue(0);
    SRSCard.find.mockResolvedValue([]);
  });

  test("rejects non-owner on POST /api/srs/review/:cardId with 404", async () => {
    SRSCard.findById.mockResolvedValue(makeCard());
    const res = await request(app)
      .post("/api/srs/review/card-1")
      .set("Authorization", `Bearer ${makeToken("other-user")}`)
      .send({ quality: 4 });

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("Card not found");
  });

  test("rejects non-owner on POST /api/srs/submit-review with 404", async () => {
    SRSCard.findById.mockResolvedValue(makeCard());
    const res = await request(app)
      .post("/api/srs/submit-review")
      .set("Authorization", `Bearer ${makeToken("other-user")}`)
      .send({ cardId: "card-1", quality: 4 });

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("Card not found");
  });

  test("rejects non-owner on GET /api/srs/stats/:cardId with 404", async () => {
    SRSCard.findById.mockResolvedValue(makeCard());
    const res = await request(app)
      .get("/api/srs/stats/card-1")
      .set("Authorization", `Bearer ${makeToken("other-user")}`);

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("Card not found");
  });

  test("rejects non-owner on POST /api/srs/toggle-suspend/:cardId with 404", async () => {
    SRSCard.findById.mockResolvedValue(makeCard());
    const res = await request(app)
      .post("/api/srs/toggle-suspend/card-1")
      .set("Authorization", `Bearer ${makeToken("other-user")}`);

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("Card not found");
  });

  test("allows owner to fetch stats and toggle suspend", async () => {
    const card = makeCard({ reviews: [{ quality: 4 }, { quality: 2 }] });
    SRSCard.findById.mockResolvedValue(card);

    const statsRes = await request(app)
      .get("/api/srs/stats/card-1")
      .set("Authorization", `Bearer ${makeToken("owner-1")}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.successRate).toBe("50.00%");

    const suspendRes = await request(app)
      .post("/api/srs/toggle-suspend/card-1")
      .set("Authorization", `Bearer ${makeToken("owner-1")}`);
    expect(suspendRes.status).toBe(200);
    expect(card.suspended).toBe(true);
    expect(card.save).toHaveBeenCalled();
  });

  test.each([-1, 6, 3.5, "4"])(
    "returns 400 for invalid quality %p",
    async (badQuality) => {
      const res = await request(app)
        .post("/api/srs/review/card-1")
        .set("Authorization", `Bearer ${makeToken("owner-1")}`)
        .send({ quality: badQuality });

      expect(res.status).toBe(400);
    }
  );

  test("POST /review/:cardId and POST /submit-review produce matching SM-2 updates", async () => {
    const cardA = makeCard();
    const cardB = makeCard();
    SRSCard.findById.mockResolvedValueOnce(cardA).mockResolvedValueOnce(cardB);

    const resA = await request(app)
      .post("/api/srs/review/card-1")
      .set("Authorization", `Bearer ${makeToken("owner-1")}`)
      .send({ quality: 4, userAnswer: "notes" });

    const resB = await request(app)
      .post("/api/srs/submit-review")
      .set("Authorization", `Bearer ${makeToken("owner-1")}`)
      .send({ cardId: "card-1", quality: 4, userAnswer: "notes" });

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
    expect(resA.body.card.interval).toBe(1);
    expect(resB.body.card.interval).toBe(1);
    expect(resA.body.card.status).toBe("review");
    expect(resB.body.card.status).toBe("review");
    expect(cardA.reviews[0].timeSpent).toBe(0);
    expect(cardB.reviews[0].timeSpent).toBe(0);
  });

  test("failed review sets card status to learning", async () => {
    const card = makeCard({ repetitions: 3, interval: 8 });
    SRSCard.findById.mockResolvedValue(card);

    const res = await request(app)
      .post("/api/srs/review/card-1")
      .set("Authorization", `Bearer ${makeToken("owner-1")}`)
      .send({ quality: 1 });

    expect(res.status).toBe(200);
    expect(res.body.card.status).toBe("learning");
    expect(res.body.card.repetitions).toBe(0);
    expect(res.body.card.interval).toBe(1);
  });

  test("GET /due-cards scopes query by authenticated userId", async () => {
    const limitMock = jest.fn().mockResolvedValue([]);
    const sortMock = jest.fn(() => ({ limit: limitMock }));
    const populateMock = jest.fn(() => ({ sort: sortMock }));
    SRSCard.find.mockReturnValue({ populate: populateMock });

    const res = await request(app)
      .get("/api/srs/due-cards")
      .set("Authorization", `Bearer ${makeToken("owner-1")}`);

    expect(res.status).toBe(200);
    expect(SRSCard.find).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "owner-1", suspended: false })
    );
  });

  test("POST /create-card creates a card when none exists", async () => {
    SRSCard.findOne.mockResolvedValue(null);
    InterviewQuestion.findById.mockResolvedValue({
      _id: "q-1",
      category: "React",
      difficulty: "Medium",
    });

    const res = await request(app)
      .post("/api/srs/create-card")
      .set("Authorization", `Bearer ${makeToken("owner-1")}`)
      .send({ questionId: "q-1" });

    expect(res.status).toBe(200);
    expect(SRSCard).toHaveBeenCalledWith({
      userId: "owner-1",
      questionId: "q-1",
      category: "React",
      difficulty: "Medium",
    });
  });
});
