"use client";

import { Mic, MicOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Tipos mínimos da Web Speech API (não fazem parte do TypeScript padrão).
interface SpeechResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface SpeechEvent {
  resultIndex: number;
  results: ArrayLike<SpeechResult>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Ditado por voz com o reconhecimento do próprio navegador (decisão 78):
 * sem IA e sem custo. Cada trecho reconhecido vai para `onText`.
 * Não aparece onde o navegador não oferece o recurso.
 */
export function DictateButton({
  onText,
  className,
  size = "icon-sm",
}: {
  onText: (chunk: string) => void;
  className?: string;
  size?: "icon-sm" | "icon";
}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  useEffect(() => {
    setSupported(recognitionCtor() !== null);
    return () => rec.current?.stop();
  }, []);

  if (!supported) return null;

  const toggle = () => {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "pt-BR";
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res?.isFinal) onTextRef.current(res[0].transcript);
      }
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed")
        toast.error("Permita o uso do microfone para ditar.");
      else if (e.error !== "no-speech" && e.error !== "aborted")
        toast.error("O ditado parou. Tente de novo.");
    };
    r.onend = () => setListening(false);
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      toast.error("Não foi possível começar o ditado.");
    }
  };

  return (
    <Button
      type="button"
      size={size}
      variant={listening ? "default" : "ghost"}
      onClick={toggle}
      aria-pressed={listening}
      aria-label={listening ? "Parar o ditado" : "Ditar por voz"}
      title={listening ? "Parar o ditado" : "Ditar por voz"}
      className={cn(
        listening &&
          "animate-pulse bg-chiclete text-oliva-profundo hover:bg-chiclete",
        className,
      )}
    >
      {listening ? <MicOff /> : <Mic />}
    </Button>
  );
}
