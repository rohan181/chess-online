"use client";

import { useEffect, useRef, type Ref, useImperativeHandle } from "react";
import { loadName } from "@/lib/client";

/** Name input, filled from this browser's saved name once mounted. */
export function NameField({ ref }: { ref: Ref<HTMLInputElement> }) {
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => input.current!);
  useEffect(() => {
    if (!input.current!.value) input.current!.value = loadName();
  }, []);
  return (
    <label className="field">
      Your name
      <input ref={input} type="text" maxLength={20} placeholder="Guest" autoComplete="nickname" />
    </label>
  );
}
