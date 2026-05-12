import { describe, expect, it } from "vitest";
import { clampWorkerBatchMaxJobs } from "@/lib/campaigns/campaign-send-job-service";

describe("clampWorkerBatchMaxJobs", () => {
  it("treats non-finite values as 1", () => {
    expect(clampWorkerBatchMaxJobs(Number.NaN)).toBe(1);
    expect(clampWorkerBatchMaxJobs(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it("floors positive fractions before clamping", () => {
    expect(clampWorkerBatchMaxJobs(3.7)).toBe(3);
    expect(clampWorkerBatchMaxJobs(0.9)).toBe(1);
  });

  it("clamps below 1 to 1 after flooring", () => {
    expect(clampWorkerBatchMaxJobs(0)).toBe(1);
    expect(clampWorkerBatchMaxJobs(-5)).toBe(1);
  });

  it("clamps above 100 to 100", () => {
    expect(clampWorkerBatchMaxJobs(101)).toBe(100);
    expect(clampWorkerBatchMaxJobs(9999)).toBe(100);
  });

  it("passes through integers in range", () => {
    expect(clampWorkerBatchMaxJobs(1)).toBe(1);
    expect(clampWorkerBatchMaxJobs(5)).toBe(5);
    expect(clampWorkerBatchMaxJobs(100)).toBe(100);
  });
});
