import { extra } from "../../android/app/src/main/assets/extra.js";
import { fetchJsonWithRetry } from "./http";
import type { ContestProvider } from "./types";

const endpoints = {
  ATCODER: "https://atcoder.jp/contests/?lang=en",
  DMOJ: "https://dmoj.ca/api/v2/contests",
  HACKERRANK: "https://www.hackerrank.com/rest/contests/upcoming?offset=0&limit=20",
  KATTIS: "https://open.kattis.com/contests",
};

export function additionalProvider(platform: keyof typeof endpoints, days = 180): ContestProvider {
  const source = platform.toLowerCase() + "-public";
  return {
    platform, source,
    async fetchContests(now) {
      const html = platform === "ATCODER" || platform === "KATTIS";
      const { body, attempts } = await fetchJsonWithRetry(endpoints[platform], {}, { retries: 1 }, html ? "html" : "json");
      const { rows, skipped } = extra(platform, body, now.getTime(), days);
      return {
        attempts, skipped,
        contests: rows.map(c => ({
          platform, source, providerContestId: c.id, name: c.name, url: c.url,
          startTime: new Date(c.startTime), division: null, kind: null,
          durationSeconds: (Date.parse(c.endTime) - Date.parse(c.startTime)) / 1000,
        })),
      };
    },
  };
}
