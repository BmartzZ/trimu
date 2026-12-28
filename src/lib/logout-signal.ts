"use client";

export const LOGOUT_EVENT = "trimu:logout";

let loggingOut = false;

export function markLoggingOut() {
  loggingOut = true;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(LOGOUT_EVENT));
  }
}

export function resetLoggingOut() {
  loggingOut = false;
}

export function isLoggingOut(): boolean {
  return loggingOut;
}
