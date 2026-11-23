const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const User = require("../models/User");
const InterviewQuestion = require("../models/InterviewQuestion");
const DSAQuestion = require("../models/DSAQuestion");
const MCQQuestion = require("../models/MCQQuestion");

const router = express.Router();

// GET /api/profile - Fetch user profile with stats
router.get("/", authMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;
    const user = await User.findById(userId).select("-password");

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    // Safe fallbacks for progress arrays
    const seenQuestions = Array.isArray(user.seenQuestions) ? user.seenQuestions : [];
    const seenDSA = Array.isArray(user.seenDSA) ? user.seenDSA : [];
    const solvedDSA = Array.isArray(user.solvedDSA) ? user.solvedDSA : [];
    const mcqAttempted = Array.isArray(user.mcqAttempted) ? user.mcqAttempted : [];
    const mcqSolved = Array.isArray(user.mcqSolved) ? user.mcqSolved : [];

    // ===== INTERVIEW QUESTIONS STATS =====
    const totalQuestions = await InterviewQuestion.countDocuments();
    const seenQuestionsCount = seenQuestions.length;

    // Category-wise breakdown
    const allQuestions = await InterviewQuestion.find().select("questionNumber category");
    const categoryStats = {};

    allQuestions.forEach((q) => {
      if (!categoryStats[q.category]) {
        categoryStats[q.category] = { seen: 0, total: 0 };
      }
      categoryStats[q.category].total += 1;

      if (seenQuestions.includes(q.questionNumber)) {
        categoryStats[q.category].seen += 1;
      }
    });

    const questions = {
      seen: seenQuestionsCount,
      total: totalQuestions,
      seenList: seenQuestions,
      categoryStats: categoryStats,
    };

    // ===== DSA STATS =====
    const totalDSA = await DSAQuestion.countDocuments();
    const seenDSACount = seenDSA.length;
    const solvedDSACount = solvedDSA.length;

    // Topic-wise breakdown
    const allDSA = await DSAQuestion.find().select("dsaNumber topic");
    const topicStats = {};

    allDSA.forEach((d) => {
      if (!topicStats[d.topic]) {
        topicStats[d.topic] = { seen: 0, solved: 0, total: 0 };
      }
      topicStats[d.topic].total += 1;

      if (seenDSA.includes(d.dsaNumber)) {
        topicStats[d.topic].seen += 1;
      }

      if (solvedDSA.includes(d.dsaNumber)) {
        topicStats[d.topic].solved += 1;
      }
    });

    const dsa = {
      seen: seenDSACount,
      solved: solvedDSACount,
      total: totalDSA,
      seenList: seenDSA,
      solvedList: solvedDSA,
      topicStats: topicStats,
    };

    // ===== MCQ STATS =====
    const totalMCQ = await MCQQuestion.countDocuments();
    const attemptedMCQCount = mcqAttempted.length;
    const solvedMCQCount = mcqSolved.length;

    // Category-wise breakdown
    const allMCQ = await MCQQuestion.find().select("questionId category");
    const mcqCategoryStats = {};

    allMCQ.forEach((m) => {
      if (!mcqCategoryStats[m.category]) {
        mcqCategoryStats[m.category] = { attempted: 0, solved: 0, total: 0 };
      }
      mcqCategoryStats[m.category].total += 1;

      if (mcqAttempted.includes(m.questionId)) {
        mcqCategoryStats[m.category].attempted += 1;
      }

      if (mcqSolved.includes(m.questionId)) {
        mcqCategoryStats[m.category].solved += 1;
      }
    });

    const mcq = {
      attempted: attemptedMCQCount,
      solved: solvedMCQCount,
      total: totalMCQ,
      attemptedList: mcqAttempted,
      solvedList: mcqSolved,
      categoryStats: mcqCategoryStats,
    };

    const srsStats = user.srsStats || {
      totalCards: 0,
      newCards: 0,
      learningCards: 0,
      reviewCards: 0,
      totalReviews: 0,
      averageEasinessFactor: 2.5
    };

    res.json({
      success: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        createdAt: user.createdAt,
        srsStats: srsStats,
      },
      questions: questions,
      dsa: dsa,
      mcq: mcq,
    });
  } catch (error) {
    console.error("Error fetching profile:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

module.exports = router;
