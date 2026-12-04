// src/components/marketing/CharlotteMark.tsx
// Zeichen des KI-Chatbots Charlotte (fragcharlotte.at), Farben wie im Charlotte-Branding:
// hell #3B5BDB mit Punkt #E8894A, dunkel #8EA6FF mit Punkt #F4A261.
export default function CharlotteMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" focusable="false">
      <path d="M47 17 A21 21 0 1 0 47 47" fill="none" strokeWidth="8" strokeLinecap="round" className="stroke-[#3B5BDB] dark:stroke-[#8EA6FF]" />
      <path d="M15 43 L8 57 L25 50 Z" className="fill-[#3B5BDB] dark:fill-[#8EA6FF]" />
      <circle cx="41" cy="32" r="5.5" className="fill-[#E8894A] dark:fill-[#F4A261]" />
    </svg>
  );
}
