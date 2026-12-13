/** Words the page uses for channels and times. Display only. */
import type { ChannelId } from "../core/types";

/** Column headers: short enough for a table at 1180 px and a phone at 375 px. */
export const SHORT: Record<ChannelId, string> = {
  square: "Till",
  website: "Website",
  doordash: "DoorDash",
  ubereats: "Uber Eats",
  skip: "Skip",
};

/** In sentences. */
export const LABEL: Record<ChannelId, string> = {
  square: "the till",
  website: "the website",
  doordash: "DoorDash",
  ubereats: "Uber Eats",
  skip: "SkipTheDishes",
};

/** Titles, where a sentence starts with the channel. */
export const TITLE: Record<ChannelId, string> = {
  square: "Till (Square POS)",
  website: "Website menu",
  doordash: "DoorDash",
  ubereats: "Uber Eats",
  skip: "SkipTheDishes",
};

export const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-CA", { hour12: false });
export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-CA", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
