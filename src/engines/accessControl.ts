export const ACCESS_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ACCESS_CODE_LENGTH = 23; // XXXXX-XXXXX-XXXXX-XXXXX (20 chars + 3 hyphens)

export interface AccessRegistrationInput {
  fullName: string;
  birthDate: string; // DD/MM/AAAA
  email: string;
  cpf: string; // XXX.XXX.XXX-XX
}

export interface AccessValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof AccessRegistrationInput, string>>;
  canonical: string;
  normalized: {
    fullName: string;
    birthDate: string;
    email: string;
    cpfDigits: string;
    maskedCpf: string;
  };
}

export function normalizeName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

export function formatBirthDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function isValidBirthDate(dateStr: string): boolean {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateStr.trim());
  if (!m) return false;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const nowYear = new Date().getUTCFullYear();
  if (year < nowYear - 120 || year > nowYear - 14) return false;
  if (month < 1 || month > 12) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

export function stripCpf(cpf: string): string {
  return cpf.replace(/\D/g, '');
}

export function formatCpfInput(raw: string): string {
  const d = stripCpf(raw).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export function maskCpfDisplay(cpf: string): string {
  const d = stripCpf(cpf);
  if (d.length !== 11) return '***.***.***-**';
  return `***.***.${d.slice(6, 9)}-${d.slice(9)}`;
}

/**
 * Validates a Brazilian CPF using the official Mod-11 check digits algorithm.
 */
export function isValidCpf(cpf: string): boolean {
  const d = stripCpf(cpf);
  if (d.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(d)) return false;

  let sum1 = 0;
  for (let i = 0; i < 9; i++) {
    sum1 += Number(d[i]) * (10 - i);
  }
  const rem1 = (sum1 * 10) % 11;
  const check1 = rem1 === 10 ? 0 : rem1;
  if (check1 !== Number(d[9])) return false;

  let sum2 = 0;
  for (let i = 0; i < 10; i++) {
    sum2 += Number(d[i]) * (11 - i);
  }
  const rem2 = (sum2 * 10) % 11;
  const check2 = rem2 === 10 ? 0 : rem2;
  return check2 === Number(d[10]);
}

export function isValidEmail(email: string): boolean {
  const clean = email.trim();
  if (clean.length < 5 || clean.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean);
}

export function formatAccessCodeInput(raw: string): string {
  const clean = raw
    .toUpperCase()
    .replace(/[^A-HJ-NP-Z2-9]/g, '')
    .slice(0, 20);
  const groups: string[] = [];
  for (let i = 0; i < clean.length; i += 5) {
    groups.push(clean.slice(i, i + 5));
  }
  return groups.join('-').slice(0, ACCESS_CODE_LENGTH);
}

export function isValidAccessCodeFormat(code: string): boolean {
  return (
    code.length === ACCESS_CODE_LENGTH &&
    /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/.test(code)
  );
}

export function buildCanonicalIdentity(input: AccessRegistrationInput): string {
  const name = normalizeName(input.fullName);
  const dob = input.birthDate.trim();
  const mail = input.email.trim().toLowerCase();
  const cpfDigits = stripCpf(input.cpf);
  return `${name}|${dob}|${mail}|${cpfDigits}`;
}

export function validateRegistrationInput(input: AccessRegistrationInput): AccessValidationResult {
  const errors: AccessValidationResult['errors'] = {};
  const cleanName = input.fullName.trim().replace(/\s+/g, ' ');
  const cleanDob = input.birthDate.trim();
  const cleanEmail = input.email.trim().toLowerCase();
  const cpfDigits = stripCpf(input.cpf);

  if (cleanName.length < 5 || cleanName.split(' ').length < 2) {
    errors.fullName = 'Informe o nome completo (nome e sobrenome).';
  }
  if (!isValidBirthDate(cleanDob)) {
    errors.birthDate = 'Data inválida. Use o formato DD/MM/AAAA.';
  }
  if (!isValidEmail(cleanEmail)) {
    errors.email = 'Informe um endereço de e-mail válido.';
  }
  if (!isValidCpf(cpfDigits)) {
    errors.cpf = 'CPF inválido (verifique o formato XXX.XXX.XXX-XX e os dígitos verificadores).';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    canonical: buildCanonicalIdentity({
      fullName: cleanName,
      birthDate: cleanDob,
      email: cleanEmail,
      cpf: cpfDigits,
    }),
    normalized: {
      fullName: cleanName,
      birthDate: cleanDob,
      email: cleanEmail,
      cpfDigits,
      maskedCpf: maskCpfDisplay(cpfDigits),
    },
  };
}

/**
 * Converts a >= 20-byte cryptographic digest into a deterministic 23-character
 * access code formatted as XXXXX-XXXXX-XXXXX-XXXXX.
 */
export function deriveAccessCodeFromDigest(digest: Uint8Array): string {
  if (digest.length < 20) {
    throw new Error('Digest insuficiente para gerar código de 23 caracteres.');
  }
  const chars: string[] = [];
  for (let i = 0; i < 20; i++) {
    chars.push(ACCESS_CODE_ALPHABET[digest[i] & 31]);
  }
  const code = `${chars.slice(0, 5).join('')}-${chars.slice(5, 10).join('')}-${chars.slice(10, 15).join('')}-${chars.slice(15, 20).join('')}`;
  if (code.length !== ACCESS_CODE_LENGTH) {
    throw new Error('Falha interna no comprimento do código de acesso.');
  }
  return code;
}
