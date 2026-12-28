"use client";
import { DevicePrompt } from "../../components/HoldingsDeviceAccess";
import "../../components/holdings.css";
import { useState } from "react";

export default function Preview() {
  const [step, setStep] = useState(0);
  return <main style={{padding:16}}>
    <button onClick={() => setStep((step + 1) % 3)}>Demo · Next state</button>
    <DevicePrompt requesting={step > 0} code={step === 1 ? "482915" : ""}
      error={step === 2 ? "Three requests are pending. Wait 10 minutes before requesting another code." : ""}
      request={() => setStep(1)} />
  </main>;
}
