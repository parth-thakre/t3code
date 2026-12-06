import { useSyncExternalStore } from "react";

export type FlipCoverSendReceipt = {
  readonly tone: "success" | "danger";
  readonly message: string;
  readonly description: string;
};

let receipt: FlipCoverSendReceipt | null = null;
let expiry: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function dismissFlipCoverSendReceipt() {
  receipt = null;
  clearTimeout(expiry);
  notify();
}

export function showFlipCoverSendReceipt(next: FlipCoverSendReceipt) {
  clearTimeout(expiry);
  receipt = next;
  notify();
  expiry = setTimeout(dismissFlipCoverSendReceipt, 4_000);
}

export function useFlipCoverSendReceipt() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => receipt,
  );
}
