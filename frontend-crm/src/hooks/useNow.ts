import { useEffect, useState } from "react";

/** Hora atual, atualizada em intervalos: o que depende do relógio acompanha com a página aberta. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const intervalId = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(intervalId);
  }, [intervalMs]);
  return now;
}
