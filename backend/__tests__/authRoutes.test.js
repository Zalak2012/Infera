const express = require("express");
const request = require("supertest");

jest.mock("../models/User", () => ({
  findOne: jest.fn(),
  create: jest.fn(),
  findOneAndUpdate: jest.fn(),
}));

jest.mock("../models/OtpToken", () => ({
  deleteMany: jest.fn().mockResolvedValue({}),
  create: jest.fn().mockResolvedValue({}),
  findOne: jest.fn(),
  schema: { path: jest.fn() },
}));

jest.mock("../utils/mailer", () => ({
  sendOTPEmail: jest.fn().mockResolvedValue(true),
}));

const bcrypt = require("bcryptjs");
const User = require("../models/User");
const OtpToken = require("../models/OtpToken");
const { sendOTPEmail } = require("../utils/mailer");
const authRoutes = require("../routes/authRoutes");

// Also verify the real OtpToken schema TTL configuration separately
const realOtpSchema = jest.requireActual("../models/OtpToken").schema;

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  return app;
}

describe("Auth Routes & OTP Password Reset (routes/authRoutes.js)", () => {
  let app;

  beforeEach(() => {
    process.env.JWT_SECRET = "auth-test-secret";
    app = buildApp();
    jest.clearAllMocks();
  });

  test("POST /register stores bcrypt hash and never returns password", async () => {
    User.findOne.mockResolvedValue(null);
    User.create.mockImplementation(async ({ name, email, password }) => ({
      _id: "u1",
      name,
      email,
      password,
    }));

    const res = await request(app).post("/api/auth/register").send({
      name: "Aayushi",
      email: "aayu@example.com",
      password: "MySecretPassword123",
    });

    expect(res.status).toBe(201);
    const savedPassword = User.create.mock.calls[0][0].password;
    expect(savedPassword).not.toBe("MySecretPassword123");
    expect(await bcrypt.compare("MySecretPassword123", savedPassword)).toBe(true);
    expect(res.body.user.password).toBeUndefined();
    expect(res.body.token).toBeTruthy();
  });

  test("POST /login rejects wrong password with 401 and succeeds with valid password", async () => {
    const hash = await bcrypt.hash("CorrectPass", 10);
    User.findOne.mockResolvedValue({
      _id: "u1",
      name: "Aayushi",
      email: "aayu@example.com",
      password: hash,
    });

    const badRes = await request(app).post("/api/auth/login").send({
      email: "aayu@example.com",
      password: "WrongPassword",
    });
    expect(badRes.status).toBe(401);

    const okRes = await request(app).post("/api/auth/login").send({
      email: "aayu@example.com",
      password: "CorrectPass",
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.user.password).toBeUndefined();
    expect(okRes.body.token).toBeTruthy();
  });

  test("POST /forgot-password replaces old OTP, generates 6-digit OTP, and emails it", async () => {
    User.findOne.mockResolvedValue({ _id: "u1", email: "aayu@example.com" });

    const res = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: " aayu@example.com " });

    expect(res.status).toBe(200);
    expect(OtpToken.deleteMany).toHaveBeenCalledWith({ email: "aayu@example.com" });
    expect(OtpToken.create).toHaveBeenCalledWith({
      email: "aayu@example.com",
      otp: expect.stringMatching(/^\d{6}$/),
    });
    const createdOtp = OtpToken.create.mock.calls[0][0].otp;
    expect(sendOTPEmail).toHaveBeenCalledWith("aayu@example.com", createdOtp);
  });

  test("POST /forgot-password cleans up OTP if email delivery fails", async () => {
    User.findOne.mockResolvedValue({ _id: "u1", email: "aayu@example.com" });
    sendOTPEmail.mockRejectedValueOnce(new Error("Gmail error"));

    const res = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "aayu@example.com" });

    expect(res.status).toBe(500);
    expect(OtpToken.deleteMany).toHaveBeenCalledTimes(2);
  });

  test("POST /verify-otp checks missing/expired, invalid, and valid OTPs", async () => {
    OtpToken.findOne.mockResolvedValueOnce(null);
    const expiredRes = await request(app)
      .post("/api/auth/verify-otp")
      .send({ email: "aayu@example.com", otp: "123456" });
    expect(expiredRes.status).toBe(400);

    OtpToken.findOne.mockResolvedValueOnce({ email: "aayu@example.com", otp: "654321" });
    const wrongRes = await request(app)
      .post("/api/auth/verify-otp")
      .send({ email: "aayu@example.com", otp: "111111" });
    expect(wrongRes.status).toBe(400);

    OtpToken.findOne.mockResolvedValueOnce({ email: "aayu@example.com", otp: "654321" });
    const okRes = await request(app)
      .post("/api/auth/verify-otp")
      .send({ email: "aayu@example.com", otp: " 654321 " });
    expect(okRes.status).toBe(200);
  });

  test("POST /reset-password rejects wrong/expired OTP and hashes + burns valid OTP", async () => {
    OtpToken.findOne.mockResolvedValueOnce({ email: "aayu@example.com", otp: "123456" });
    const wrongRes = await request(app).post("/api/auth/reset-password").send({
      email: "aayu@example.com",
      otp: "999999",
      newPassword: "NewPassword123",
    });
    expect(wrongRes.status).toBe(400);
    expect(User.findOneAndUpdate).not.toHaveBeenCalled();

    OtpToken.findOne.mockResolvedValueOnce(null);
    const expiredRes = await request(app).post("/api/auth/reset-password").send({
      email: "aayu@example.com",
      otp: "123456",
      newPassword: "NewPassword123",
    });
    expect(expiredRes.status).toBe(400);

    OtpToken.findOne.mockResolvedValueOnce({ email: "aayu@example.com", otp: "123456" });
    const okRes = await request(app).post("/api/auth/reset-password").send({
      email: "aayu@example.com",
      otp: "123456",
      newPassword: "NewPassword123",
    });
    expect(okRes.status).toBe(200);

    const updatedHash = User.findOneAndUpdate.mock.calls[0][1].password;
    expect(await bcrypt.compare("NewPassword123", updatedHash)).toBe(true);
    expect(OtpToken.deleteMany).toHaveBeenCalledWith({ email: "aayu@example.com" });
  });

  test("OtpToken schema is configured with 600s (10 min) TTL expiry", () => {
    const createdAtPath = realOtpSchema.path("createdAt");
    expect(createdAtPath.options.expires).toBe(600);
  });
});
