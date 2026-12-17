export interface AstronautAvatar {
  id: string;
  label: string;
  accent: string;
  svg: string;
}

/**
 * 10 stylized, playful abstract astronaut SVG avatars (self-contained with unique defs IDs).
 */
export const ASTRONAUT_AVATARS: readonly AstronautAvatar[] = [
  {
    id: 'astro-espresso',
    label: 'Zero-G Espresso',
    accent: '#ff9f43',
    svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Zero-G Espresso">
      <defs>
        <radialGradient id="bg-espresso" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stop-color="#2c2142"/>
          <stop offset="100%" stop-color="#110c1c"/>
        </radialGradient>
        <linearGradient id="visor-espresso" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ffbe76"/>
          <stop offset="100%" stop-color="#e17055"/>
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="58" fill="url(#bg-espresso)"/>
      <circle cx="22" cy="28" r="2" fill="#fff3c4"/>
      <circle cx="96" cy="24" r="1.5" fill="#fff"/>
      <circle cx="92" cy="84" r="2" fill="#ffbe76"/>
      <path d="M26 112 C28 84 92 84 94 112 Z" fill="#f5f6fa"/>
      <rect x="44" y="88" width="32" height="14" rx="5" fill="#ff9f43"/>
      <circle cx="60" cy="54" r="30" fill="#ecf0f1" stroke="#cbd5e1" stroke-width="3"/>
      <rect x="37" y="37" width="46" height="32" rx="16" fill="url(#visor-espresso)"/>
      <path d="M44 45 Q55 39 70 43" stroke="#fff7ed" stroke-width="3.5" stroke-linecap="round" fill="none" opacity="0.75"/>
      <circle cx="26" cy="44" r="6" fill="#6f4e37"/>
      <path d="M24 34 Q22 27 27 23 M29 35 Q32 28 28 22" stroke="#f8fafc" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.8"/>
      <circle cx="92" cy="48" r="4" fill="#d4a373"/>
      <rect x="49" y="51" width="6" height="6" rx="2" fill="#1e1b4b"/>
      <rect x="65" y="51" width="6" height="6" rx="2" fill="#1e1b4b"/>
    </svg>`,
  },
  {
    id: 'astro-banana',
    label: 'Cosmic Banana',
    accent: '#ffd32a',
    svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Cosmic Banana">
      <defs>
        <radialGradient id="bg-banana" cx="50%" cy="40%" r="70%">
          <stop offset="0%" stop-color="#1e3799"/>
          <stop offset="100%" stop-color="#0c1538"/>
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="58" fill="url(#bg-banana)"/>
      <circle cx="24" cy="36" r="2.2" fill="#fff"/>
      <circle cx="98" cy="34" r="2" fill="#ffeaa7"/>
      <path d="M30 112 L38 82 L82 82 L90 112 Z" fill="#dff9fb"/>
      <circle cx="60" cy="54" r="29" fill="#f1f5f9"/>
      <circle cx="60" cy="54" r="21" fill="#1e293b"/>
      <path d="M47 42 C41 55 48 69 65 70 C57 62 56 49 60 39 Z" fill="#ffd32a" stroke="#f59e0b" stroke-width="1.5"/>
      <circle cx="53" cy="52" r="2.2" fill="#111827"/>
      <circle cx="60" cy="55" r="2.2" fill="#111827"/>
      <path d="M68 42 L74 44 M69 50 L75 49" stroke="#7dd3fc" stroke-width="2" stroke-linecap="round" opacity="0.65"/>
      <rect x="46" y="88" width="28" height="10" rx="4" fill="#ffd32a"/>
    </svg>`,
  },
  {
    id: 'astro-cat',
    label: 'Astro-Meow',
    accent: '#ff6b81',
    svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Astro-Meow">
      <defs>
        <radialGradient id="bg-cat" cx="40%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#3b1d4a"/>
          <stop offset="100%" stop-color="#170b1e"/>
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="58" fill="url(#bg-cat)"/>
      <circle cx="20" cy="62" r="1.8" fill="#fda4af"/>
      <circle cx="98" cy="48" r="2.2" fill="#fff"/>
      <path d="M26 112 C28 84 92 84 94 112 Z" fill="#f8fafc"/>
      <path d="M35 34 L39 14 L53 27 Z" fill="#e2e8f0" stroke="#94a3b8" stroke-width="2"/>
      <path d="M85 34 L81 14 L67 27 Z" fill="#e2e8f0" stroke="#94a3b8" stroke-width="2"/>
      <circle cx="60" cy="54" r="29" fill="#f1f5f9"/>
      <circle cx="60" cy="55" r="22" fill="#1e1b4b"/>
      <circle cx="51" cy="52" r="4" fill="#fb7185"/>
      <circle cx="69" cy="52" r="4" fill="#fb7185"/>
      <polygon points="60,57 57,61 63,61" fill="#fda4af"/>
      <path d="M40 58 L48 59 M40 63 L48 62 M80 58 L72 59 M80 63 L72 62" stroke="#f8fafc" stroke-width="1.6" stroke-linecap="round"/>
      <circle cx="60" cy="96" r="7" fill="#ff6b81"/>
    </svg>`,
  },
  {
    id: 'astro-disco',
    label: 'Orbital Disco',
    accent: '#54a0ff',
    svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Orbital Disco">
      <defs>
        <radialGradient id="bg-disco" cx="50%" cy="45%" r="70%">
          <stop offset="0%" stop-color="#0f2b46"/>
          <stop offset="100%" stop-color="#050b14"/>
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="58" fill="url(#bg-disco)"/>
      <path d="M18 24 L22 24 M20 22 L20 26 M96 28 L102 28 M99 25 L99 31 M25 82 L29 82 M27 80 L27 84" stroke="#74b9ff" stroke-width="2" stroke-linecap="round"/>
      <path d="M27 112 L34 83 L86 83 L93 112 Z" fill="#e2e8f0"/>
      <circle cx="60" cy="53" r="30" fill="#cbd5e1"/>
      <circle cx="60" cy="53" r="24" fill="#38bdf8"/>
      <line x1="36" y1="45" x2="84" y2="45" stroke="#0f172a" stroke-width="2"/>
      <line x1="36" y1="53" x2="84" y2="53" stroke="#0f172a" stroke-width="2"/>
      <line x1="37" y1="61" x2="83" y2="61" stroke="#0f172a" stroke-width="2"/>
      <line x1="50" y1="30" x2="50" y2="76" stroke="#0f172a" stroke-width="2"/>
      <line x1="60" y1="29" x2="60" y2="77" stroke="#0f172a" stroke-width="2"/>
      <line x1="70" y1="30" x2="70" y2="76" stroke="#0f172a" stroke-width="2"/>
      <rect x="47" y="47" width="8" height="8" fill="#fef08a"/>
      <rect x="65" y="55" width="8" height="8" fill="#f472b6"/>
      <polygon points="60,86 67,96 60,106 53,96" fill="#54a0ff"/>
    </svg>`,
  },
  {
    id: 'astro-rubberduck',
    label: 'Docking Duck',
    accent: '#feca57',
    svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Docking Duck">
      <defs>
        <radialGradient id="bg-duck" cx="45%" cy="35%" r="70%">
          <stop offset="0%" stop-color="#134e4a"/>
          <stop offset="100%" stop-color="#062120"/>
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="58" fill="url(#bg-duck)"/>
      <circle cx="24" cy="30" r="2" fill="#99f6e4"/>
      <circle cx="94" cy="38" r="2" fill="#fff"/>
      <path d="M27 112 C28 84 92 84 93 112 Z" fill="#f8fafc"/>
      <circle cx="60" cy="54" r="29" fill="#e2e8f0"/>
      <circle cx="60" cy="54" r="22" fill="#0ea5e9" fill-opacity="0.32" stroke="#7dd3fc" stroke-width="2"/>
      <circle cx="60" cy="56" r="14" fill="#facc15"/>
      <circle cx="54" cy="51" r="2.3" fill="#0f172a"/>
      <circle cx="66" cy="51" r="2.3" fill="#0f172a"/>
      <ellipse cx="60" cy="59" rx="7" ry="4" fill="#fb923c"/>
      <path d="M52 38 Q60 32 68 38" stroke="#fff" stroke-width="2.5" stroke-linecap="round" fill="none" opacity="0.8"/>
      <rect x="48" y="90" width="24" height="9" rx="4" fill="#facc15"/>
    </svg>`,
  },
  {
    id: 'astro-noodle',
    label: 'Spaghettification',
    accent: '#ff7979',
    svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Spaghettification">
      <defs>
        <radialGradient id="bg-noodle" cx="50%" cy="50%" r="65%">
          <stop offset="0%" stop-color="#4c1d95"/>
          <stop offset="100%" stop-color="#090414"/>
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="58" fill="url(#bg-noodle)"/>
      <ellipse cx="60" cy="55" rx="45" ry="18" fill="none" stroke="#c084fc" stroke-width="2" stroke-dasharray="6 4" transform="rotate(-18 60 55)"/>
      <path d="M44 112 Q46 84 52 72 L68 72 Q74 84 76 112 Z" fill="#f1f5f9"/>
      <ellipse cx="60" cy="49" rx="18" ry="28" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2.5"/>
      <ellipse cx="60" cy="47" rx="12" ry="19" fill="#ff7979"/>
      <path d="M55 39 L55 56 M65 39 L65 56" stroke="#1e1b4b" stroke-width="3" stroke-linecap="round"/>
      <circle cx="24" cy="42" r="2" fill="#f9a8d4"/>
      <circle cx="95" cy="70" r="2.5" fill="#fde047"/>
    </svg>`,
  },
  {
    id: 'astro-cactus',
    label: 'Space Cactus',
    accent: '#4be37a',
    svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Space Cactus">
      <defs>
        <radialGradient id="bg-cactus" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#1e293b"/>
          <stop offset="100%" stop-color="#090d16"/>
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="58" fill="url(#bg-cactus)"/>
      <circle cx="22" cy="34" r="2" fill="#bbf7d0"/>
      <circle cx="94" cy="26" r="2.2" fill="#fff"/>
      <path d="M26 112 L34 83 L86 83 L94 112 Z" fill="#f1f5f9"/>
      <rect x="47" y="88" width="26" height="10" rx="4" fill="#4be37a"/>
      <circle cx="60" cy="54" r="29" fill="#cbd5e1"/>
      <circle cx="60" cy="54" r="22" fill="#0f172a"/>
      <rect x="52" y="40" width="16" height="29" rx="8" fill="#22c55e"/>
      <path d="M45 55 L45 48 A4 4 0 0 1 52 48 L52 55 Z" fill="#16a34a"/>
      <path d="M68 58 L68 50 A4 4 0 0 1 75 50 L75 58 Z" fill="#16a34a"/>
      <circle cx="60" cy="38" r="4" fill="#f43f5e"/>
      <circle cx="56" cy="50" r="2" fill="#052e16"/>
      <circle cx="64" cy="50" r="2" fill="#052e16"/>
    </svg>`,
  },
  {
    id: 'astro-toast',
    label: 'Toasted Re-entry',
    accent: '#e17055',
    svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Toasted Re-entry">
      <defs>
        <radialGradient id="bg-toast" cx="50%" cy="60%" r="70%">
          <stop offset="0%" stop-color="#7c2d12"/>
          <stop offset="100%" stop-color="#1a0b07"/>
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="58" fill="url(#bg-toast)"/>
      <path d="M22 92 Q60 108 98 92" stroke="#fb923c" stroke-width="5" stroke-linecap="round" fill="none" opacity="0.7"/>
      <path d="M28 112 L34 84 L86 84 L92 112 Z" fill="#e2e8f0"/>
      <circle cx="60" cy="53" r="29" fill="#f8fafc"/>
      <circle cx="60" cy="53" r="22" fill="#1e293b"/>
      <path d="M46 46 C44 39 76 39 74 46 L73 67 C73 69 47 69 47 67 Z" fill="#d97706" stroke="#92400e" stroke-width="2"/>
      <rect x="52" y="47" width="16" height="14" rx="2" fill="#fde68a"/>
      <rect x="56" y="51" width="8" height="6" rx="1" fill="#facc15"/>
      <circle cx="28" cy="28" r="2" fill="#fed7aa"/>
      <circle cx="94" cy="34" r="2" fill="#fed7aa"/>
    </svg>`,
  },
  {
    id: 'astro-octopus',
    label: '8-Axis Pilot',
    accent: '#a29bfe',
    svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="8-Axis Pilot">
      <defs>
        <radialGradient id="bg-octo" cx="40%" cy="35%" r="70%">
          <stop offset="0%" stop-color="#312e81"/>
          <stop offset="100%" stop-color="#0f0e29"/>
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="58" fill="url(#bg-octo)"/>
      <circle cx="22" cy="40" r="2" fill="#c7d2fe"/>
      <circle cx="96" cy="30" r="2.2" fill="#fff"/>
      <path d="M24 112 Q32 82 48 84 L72 84 Q88 82 96 112 Z" fill="#e2e8f0"/>
      <circle cx="60" cy="54" r="29" fill="#f8fafc"/>
      <circle cx="60" cy="54" r="22" fill="#1e1b4b"/>
      <circle cx="60" cy="49" r="13" fill="#a29bfe"/>
      <path d="M47 61 Q50 69 54 62 M55 62 Q60 70 65 62 M66 62 Q70 69 73 61" stroke="#a29bfe" stroke-width="4" stroke-linecap="round" fill="none"/>
      <circle cx="55" cy="48" r="3" fill="#fff"/>
      <circle cx="65" cy="48" r="3" fill="#fff"/>
      <circle cx="55" cy="48" r="1.4" fill="#1e1b4b"/>
      <circle cx="65" cy="48" r="1.4" fill="#1e1b4b"/>
      <circle cx="38" cy="96" r="4" fill="#a29bfe"/>
      <circle cx="82" cy="96" r="4" fill="#a29bfe"/>
    </svg>`,
  },
  {
    id: 'astro-cheese',
    label: 'Moon Cheese',
    accent: '#fdcb6e',
    svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Moon Cheese">
      <defs>
        <radialGradient id="bg-cheese" cx="35%" cy="35%" r="70%">
          <stop offset="0%" stop-color="#1e293b"/>
          <stop offset="100%" stop-color="#04070d"/>
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="58" fill="url(#bg-cheese)"/>
      <circle cx="24" cy="28" r="2" fill="#fef08a"/>
      <circle cx="96" cy="44" r="2" fill="#fff"/>
      <path d="M27 112 L35 83 L85 83 L93 112 Z" fill="#f1f5f9"/>
      <circle cx="60" cy="54" r="29" fill="#e2e8f0"/>
      <circle cx="60" cy="54" r="22" fill="#0f172a"/>
      <polygon points="44,64 60,38 78,64" fill="#fdcb6e" stroke="#f59e0b" stroke-width="2" stroke-linejoin="round"/>
      <circle cx="58" cy="53" r="3" fill="#b45309" opacity="0.65"/>
      <circle cx="66" cy="59" r="2.2" fill="#b45309" opacity="0.65"/>
      <circle cx="53" cy="60" r="1.8" fill="#b45309" opacity="0.65"/>
      <path d="M46 43 A18 18 0 0 1 72 42" stroke="#bae6fd" stroke-width="2.5" stroke-linecap="round" fill="none" opacity="0.7"/>
      <polygon points="60,87 67,100 53,100" fill="#fdcb6e"/>
    </svg>`,
  },
];

export function getAvatarById(id: string): AstronautAvatar {
  return ASTRONAUT_AVATARS.find((a) => a.id === id) ?? ASTRONAUT_AVATARS[0];
}
