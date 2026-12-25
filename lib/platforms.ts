import type { PlatformId } from "@/types/contest";

export interface PlatformMeta {
  id: PlatformId;
  name: string;
  short: string;
  home: string;
  /** Identity color. Validated as a set for dark-surface contrast and colorblind separation (dataviz validator). */
  color: string;
}

export const PLATFORM_META: Record<PlatformId, PlatformMeta> = {
  LEETCODE: { id: "LEETCODE", name: "LeetCode", short: "LC", home: "https://leetcode.com/contest/", color: "#C98220" },
  CODEFORCES: { id: "CODEFORCES", name: "Codeforces", short: "CF", home: "https://codeforces.com/contests", color: "#5B86E5" },
  CODECHEF: { id: "CODECHEF", name: "CodeChef", short: "CC", home: "https://www.codechef.com/contests", color: "#C46FA8" },
  ATCODER: { id: "ATCODER", name: "AtCoder", short: "AC", home: "https://atcoder.jp/contests/", color: "#72D6C2" },
  DMOJ: { id: "DMOJ", name: "DMOJ", short: "DM", home: "https://dmoj.ca/contests/", color: "#E9CD6A" },
  HACKERRANK: { id: "HACKERRANK", name: "HackerRank", short: "HR", home: "https://www.hackerrank.com/contests", color: "#69D48C" },
  KATTIS: { id: "KATTIS", name: "Kattis", short: "KT", home: "https://open.kattis.com/contests", color: "#A995FF" },
};

export function platformName(p: PlatformId): string {
  return PLATFORM_META[p].name;
}
