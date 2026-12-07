// src/next-auth.d.ts
import 'next-auth';
// KORREKTUR 1: DefaultUser importieren
import { DefaultSession, User as DefaultUser } from 'next-auth';
import type { LogoDarkMode } from '@/lib/mandant-logo';

declare module 'next-auth' {
  
  /**
   * KORREKTUR 2: Die User-Schnittstelle erweitern.
   * Dies ist der Typ, der vom `authorize`-Callback zurückgegeben
   * und an den `jwt`-Callback beim Login übergeben wird.
   */
  interface User extends DefaultUser {
    role: 'BENUTZER' | 'ADMIN' | 'SUPERADMIN';
    mandant_id?: string | null;
    ansprache?: string | null;
    permissions?: string[];
    logo_url?: string | null;
    logo_url_dark?: string | null;
    logo_dark_mode?: LogoDarkMode | null;
    domain?: string | null;                  // <--- NEU
    gsc_site_url?: string | null;
    ga4_property_id?: string | null;         // <--- NEU
    google_ads_sheet_id?: string | null;     // <--- NEU
    brand_keywords?: string[] | null;        // <--- NEU (Prompt-Tracking v3)
    settings_show_prompt_tracking?: boolean | null;
    is_demo?: boolean;
    password_fingerprint?: string;
    two_factor_enabled?: boolean;
  }

  /**
   * Extends the built-in session type to include our custom properties.
   */
  interface Session {
    // These are the properties we are adding
    accessToken?: string;
    refreshToken?: string;

    // This extends the existing user object
    user: {
      id: string;
      role: 'BENUTZER' | 'ADMIN' | 'SUPERADMIN';
      mandant_id?: string | null;
      ansprache?: string | null;
      permissions?: string[];
      logo_url?: string | null;
      logo_url_dark?: string | null;
      logo_dark_mode?: LogoDarkMode | null;
      domain?: string | null;                  // <--- NEU
      gsc_site_url?: string | null;
      ga4_property_id?: string | null;         // <--- NEU
      google_ads_sheet_id?: string | null;     // <--- NEU
      brand_keywords?: string[] | null;        // <--- NEU (Prompt-Tracking v3)
      settings_show_prompt_tracking?: boolean | null;
      is_demo?: boolean;
      /** Admin ohne aktive Zwei-Faktor-Anmeldung: muss sie zuerst einrichten. */
      two_factor_setup_required?: boolean;
    } & DefaultSession['user'];
  }
}

declare module 'next-auth/jwt' {
  /**
   * Extends the built-in JWT type.
   */
  interface JWT {
    id: string;
    accessToken?: string;
    refreshToken?: string;
    role: 'BENUTZER' | 'ADMIN' | 'SUPERADMIN';
    mandant_id?: string | null;
    ansprache?: string | null;
    permissions?: string[];
    logo_url?: string | null;
    logo_url_dark?: string | null;
    logo_dark_mode?: LogoDarkMode | null;
    domain?: string | null;                  // <--- NEU
    gsc_site_url?: string | null;
    ga4_property_id?: string | null;         // <--- NEU
    google_ads_sheet_id?: string | null;     // <--- NEU
    brand_keywords?: string[] | null;        // <--- NEU (Prompt-Tracking v3)
    settings_show_prompt_tracking?: boolean | null;
    is_demo?: boolean;
    password_fingerprint?: string;
    two_factor_enabled?: boolean;
    refreshed_at?: number;
  }
}
