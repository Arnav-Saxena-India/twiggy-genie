import type { UIMessage } from "ai";

// Words people use in Hinglish but not in English. Left out on purpose: "main", "me", "do", "to" and "the".
const HINGLISH_WORDS = new Set(
  `kuch kuchh bhejo bhej bhejdo andar chahiye chaiye hai hain hoon mujhe mujhko mera meri mere hum humein aap aapka
  karo kardo karna karun kar dedo dena dijiye nahi nahin nai mat teekha tikha chatpata meetha accha acha achha
  khana khaana khila khilao aur haan haanji theek thik bhai yaar wala wali wale sasta saste jaldi thoda zyada jyada
  mangwa mangwao mangao manga lao laga lagao hata hatao kitna kitne kitni kya kyun kaun kaunsa kab kahan koi abhi
  ruko bas ek ke ka ki ko se ho logon liye baat`.split(/\s+/),
);
// These say nothing about the language: short answers, and the texts our own buttons send.
const NEUTRAL =
  /^(ok|okay|yes|no|\d+|yes, place the order|make it two|show me the total|what else is good there\?|where is my order\?|cancel my order|add one .+ \(₹.+\) from .+)[.!]*$/i;

const textOf = (message: UIMessage) => message.parts.map((part) => (part.type === "text" ? part.text : "")).join(" ").trim();

export const isHinglish = (text: string) => text.toLowerCase().split(/[^a-z]+/).some((word) => HINGLISH_WORDS.has(word));

// Goes by the user's latest message that shows a language. English if there is none.
export function replyLanguage(messages: UIMessage[]) {
  const latest = messages.findLast((message) => message.role === "user" && !NEUTRAL.test(textOf(message)));
  return latest && isHinglish(textOf(latest)) ? "Hinglish" : "English";
}
