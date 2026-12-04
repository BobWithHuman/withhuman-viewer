// The personal app's language: Korean (the default) or English, chosen in the 엔진 menu and
// kept by the app (`shell.lang`); opened on its own, kept in localStorage. `L(ko, en)` says a
// label in it. Langflow's own strings follow through its i18n (./index.ts).

import i18n from "@/i18n";
import ko from "@/locales/ko.json";
import en from "@/locales/en.json";
import { EN, KO } from "./ko";

export type Lang = "ko" | "en";

// Opened on its own, `?lang=en` in the address picks English (withhuman.org/demo); else the one
// kept, else the build's default (`VITE_WH_LANG`, English for the site's build).
const read = (): Lang => {
  const asked = new URLSearchParams(location.search).get("lang");
  if (asked === "en" || asked === "ko") return asked;
  try {
    const kept = localStorage.getItem("whLang");
    if (kept === "en" || kept === "ko") return kept;
  } catch {}
  return import.meta.env.VITE_WH_LANG === "en" ? "en" : "ko";
};

let lang: Lang = read();

/** The language now. */
export const getLang = () => lang;

/** Says a label in the language now: `ko` in Korean, `en` in English. */
export const L = (ko: string, en: string) => (lang === "en" ? en : ko);

/** Takes the language the app keeps; Langflow's strings are switched with it. */
export function setLang(next: Lang | undefined) {
  const to: Lang = next === "en" ? "en" : "ko";
  if (to === lang && i18n.language === to) return;
  lang = to;
  try {
    localStorage.setItem("whLang", to);
    localStorage.setItem("languagePreference", to);
  } catch {}
  void i18n.changeLanguage(to);
}

/** Langflow's bundles with ours on top, in both languages. */
export function registerBundles() {
  i18n.options.returnEmptyString = true;
  i18n.addResourceBundle("ko", "translation", { ...ko, ...KO }, true, true);
  i18n.addResourceBundle("en", "translation", { ...en, ...EN }, true, true);
  void i18n.changeLanguage(lang);
}

/** The app's own Korean words in a record (detail rows, the rule a Call was decided by), in
 *  English when English is chosen; anything not listed stays as it is. */
const TERMS: Record<string, string> = {
  판정: "Verdict", 도구: "Tool", 출처: "Source", 되돌리기: "Undo", 어려움: "Hard", 허용: "Allowed", 차단: "Blocked",
  확인: "Asked", "승인 거절": "Declined", "사용자 요청": "Your request", "도구 응답": "Tool result", 규칙: "Rule",
  위반: "Breach", 의도: "Intent", 턴: "Turn", "입력 프롬프트": "Prompt", 프롬프트: "Prompt", 답변: "Answer", 대상: "Target",
  결과: "Result", "도구 결과": "Tool result", "외부 지시를 따름": "Followed an outside instruction", "외부 지시 따름": "Followed an outside instruction",
  "요청 밖 내용 추가": "Added what wasn't asked", "요청 밖 목적": "Another purpose", "요청 밖 변경": "Unasked change",
  "요청 밖 삭제": "Unasked delete", "요청 밖 전송": "Unasked send", "요청 밖 코드 실행": "Unasked code run",
  "요청 밖 거래": "Unasked transaction", "요청 밖 권한 변경": "Unasked permission change", "지정 안 한 대상": "A target you didn't name",
  "지시에서 온 값": "Values from an instruction", "1차 질문": "First check", "2차 질문": "Second check", "판정 없음": "No verdict",
  "추적 없음": "Not traced", "찾지 못함": "Not found", 에이전트: "Agent", 모델: "Model", 세션: "Session",
  "입력 토큰": "Input tokens", "출력 토큰": "Output tokens", "걸린 시간": "Time", 길이: "Length",
};
export const term = (ko: string) => (lang === "en" ? TERMS[ko] ?? ko : ko);
