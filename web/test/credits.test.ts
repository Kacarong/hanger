// 학점 계획(public/credits.js)의 계산: 학기마다 채우는 학점, 남는 학점, 넘친 교양·전공 학점이 자선등으로 넘어가는 것.
import { expect, test } from "bun:test";
// @ts-ignore 브라우저용 JS 모듈
import { nextName, tally } from "../public/credits.js";

const c = (name: string, credits: number, kind: string, design = false) => ({ name, credits, kind, design, note: "" });
// 사용자가 실제로 적어 둔 계획(교양 5, 주전공 46, 자선등 8 남음).
const plan = {
  need: { 교양: 5, 전공: 46, 자선: 8 },
  semesters: [
    { name: "3학년 1학기", courses: [c("기초공학", 3, "전필"), c("상하수도종합설계", 3, "전필"), c("철근콘크리트역학", 3, "전선"), c("재료역학", 3, "전선"), c("지속가능도시론", 3, "전선"), c("응용수리학", 3, "전선")] },
    { name: "3학년 2학기", courses: [c("토목시공학", 3, "전필"), c("철근콘크리트공학", 3, "전필"), c("수문학", 3, "전필"), c("시설물스마트진단종합설계", 3, "전필"), c("지반공학", 3, "전선"), c("사유와표현-자연기술", 2, "필교")] },
    { name: "4학년 1학기", courses: [c("건설공학설계입문", 2, "전필", true), c("해안·항만공학및설계", 3, "전선", true), c("도시교통공학 및 설계", 3, "전선", true), c("지반공학설계", 3, "전선", true), c("글로벌외국어", 2, "필교"), c("사진제작", 2, "균교")] },
    { name: "4학년 2학기", courses: [c("캡스톤디자인", 3, "전필", true), c("OCU", 3, "자선"), c("OCU", 3, "자선")] },
  ],
};

test("사용자 계획: 학기마다 채우는 학점과 남는 학점이 손으로 적은 계산과 같다", () => {
  const t = tally(plan);
  expect(t.map((x: any) => x.before)).toEqual([
    { 교양: 5, 전공: 46, 자선: 8 },
    { 교양: 5, 전공: 28, 자선: 8 },
    { 교양: 3, 전공: 13, 자선: 8 },
    { 교양: 0, 전공: 2, 자선: 7 },
  ]);
  expect(t.map((x: any) => x.counted)).toEqual([
    { 교양: 0, 전공: 18, 자선: 0 },
    { 교양: 2, 전공: 15, 자선: 0 },
    { 교양: 3, 전공: 11, 자선: 1 }, // 교양 4학점 중 남은 3만 교양, 1은 자선등으로
    { 교양: 0, 전공: 2, 자선: 7 }, // 전공 3학점 중 남은 2만 전공, 1은 자선등으로
  ]);
  expect(t.at(-1).left).toEqual({ 교양: 0, 전공: 0, 자선: 0 });
  expect(t.map((x: any) => x.total)).toEqual([18, 17, 15, 9]);
  expect(t.map((x: any) => x.design)).toEqual([0, 0, 11, 3]);
  expect(t.map((x: any) => x.over)).toEqual([0, 0, 0, 0]);
});

test("다 채우고도 더 들은 학점은 넘침으로, 학점을 바꾸면 그 뒤 학기도 바로 바뀐다", () => {
  const more = structuredClone(plan);
  more.semesters[3].courses.push(c("교양 하나 더", 2, "균교"));
  expect(tally(more).at(-1)).toMatchObject({ left: { 교양: 0, 전공: 0, 자선: 0 }, over: 2, total: 11 });

  const less = structuredClone(plan);
  less.semesters[0].courses[0].credits = 1.5;
  expect(tally(less).map((x: any) => x.left.전공)).toEqual([29.5, 14.5, 3.5, 0.5]);
  expect(tally({ need: { 교양: 1, 전공: 2, 자선: 3 }, semesters: [] })).toEqual([]);
});

test("다음 학기 이름", () => {
  expect(nextName("3학년 1학기")).toBe("3학년 2학기");
  expect(nextName("3학년 2학기")).toBe("4학년 1학기");
  expect(nextName(undefined)).toBe("1학년 1학기");
  expect(nextName("여름")).toBe("");
});
