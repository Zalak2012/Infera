const {
  PASS_QUALITY,
  MIN_EASINESS_FACTOR,
  calculateNextReview,
  statusAfterReview,
} = require("../utils/srsAlgorithm");

describe("SuperMemo SM-2 algorithm (srsAlgorithm.js)", () => {
  test("first pass (quality >= 3) sets interval to 1 day and repetitions to 1", () => {
    const card = { easinessFactor: 2.5, repetitions: 0, interval: 1 };
    const result = calculateNextReview(card, 4);

    expect(result.repetitions).toBe(1);
    expect(result.interval).toBe(1);
    expect(statusAfterReview(4)).toBe("review");
  });

  test("second pass sets interval to 3 days and repetitions to 2", () => {
    const card = { easinessFactor: 2.5, repetitions: 1, interval: 1 };
    const result = calculateNextReview(card, 4);

    expect(result.repetitions).toBe(2);
    expect(result.interval).toBe(3);
  });

  test("third pass multiplies previous interval by updated easinessFactor", () => {
    const card = { easinessFactor: 2.5, repetitions: 2, interval: 3 };
    const result = calculateNextReview(card, 5);

    expect(result.repetitions).toBe(3);
    expect(result.easinessFactor).toBe(2.6);
    expect(result.interval).toBe(Math.round(3 * 2.6));
  });

  test("failed review (quality < 3) resets repetitions to 0 and interval to 1 day", () => {
    const card = { easinessFactor: 2.5, repetitions: 4, interval: 15 };
    const result = calculateNextReview(card, 2);

    expect(result.repetitions).toBe(0);
    expect(result.interval).toBe(1);
    expect(statusAfterReview(2)).toBe("learning");
  });

  test("easinessFactor never drops below 1.3", () => {
    let card = { easinessFactor: 1.4, repetitions: 1, interval: 1 };
    for (let i = 0; i < 5; i++) {
      card = calculateNextReview(card, 0);
    }
    expect(card.easinessFactor).toBeGreaterThanOrEqual(MIN_EASINESS_FACTOR);
    expect(card.easinessFactor).toBe(1.3);
  });

  test("nextReviewDate is scheduled interval days in the future", () => {
    const before = Date.now();
    const card = { easinessFactor: 2.5, repetitions: 1, interval: 1 };
    const result = calculateNextReview(card, PASS_QUALITY);
    const diffDays = (result.nextReviewDate.getTime() - before) / (1000 * 60 * 60 * 24);

    expect(diffDays).toBeGreaterThan(2.9);
    expect(diffDays).toBeLessThan(3.1);
  });

  test.each([-1, 6, 3.5, "4", null, undefined])(
    "throws on invalid quality: %p",
    (badQuality) => {
      const card = { easinessFactor: 2.5, repetitions: 0, interval: 1 };
      expect(() => calculateNextReview(card, badQuality)).toThrow();
    }
  );
});
