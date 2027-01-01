import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  AlertTriangle,
  ArrowRight,
  ExternalLink,
} from 'lucide-react';
import {
  ACCESS_CODE_LENGTH,
  deriveAccessCodeFromDigest,
  formatAccessCodeInput,
  formatBirthDateInput,
  formatCpfInput,
  isValidAccessCodeFormat,
  isValidCpf,
  isValidEmail,
  validateRegistrationInput,
} from '../engines/accessControl';

interface StaticAccessRecord {
  code: string;
  name: string;
  email: string;
  maskedCpf: string;
}

// Strict in-memory fallback map used only on static hosts (e.g., Netlify) without /api/* backend.
// Never persisted to localStorage/sessionStorage to avoid exposing CPF or session data.
const staticAccessRecords = new Map<string, StaticAccessRecord>();

function isJsonResponse(resp: Response): boolean {
  const ct = (resp.headers.get('content-type') || '').toLowerCase();
  return ct.includes('application/json');
}

function shouldUseStaticFallback(resp: Response): boolean {
  return !isJsonResponse(resp) || resp.status === 404 || resp.status === 405;
}

async function generateStaticAccessCode(canonical: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Navegador sem suporte a Web Crypto (SHA-256) para gerar o código em modo estático.');
  }
  const payload = new TextEncoder().encode(`SYGMA-STATIC-2027:${canonical}`);
  const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', payload);
  return deriveAccessCodeFromDigest(new Uint8Array(hashBuffer));
}

export interface AuthSession {
  token: string;
  name: string;
  email: string;
  maskedCpf: string;
}

interface SplashAccessScreenProps {
  onAuthenticated: (session: AuthSession) => void;
}

const BOOT_STEPS = [
  { threshold: 0, label: 'Inicializando núcleo geométrico CAD 2D/3D...' },
  { threshold: 22, label: 'Carregando motores hidráulicos (Hazen-Williams / Darcy-Weisbach)...' },
  { threshold: 48, label: 'Sincronizando biblioteca normativa (NFPA 13 / NBR 10897 / EN 12845)...' },
  { threshold: 72, label: 'Preparando visualizador BIM 3D / IFC4 e Casa de Bombas...' },
  { threshold: 92, label: 'Ativando verificação de acesso (23 caracteres)...' },
  { threshold: 100, label: 'Sistema pronto — Informe seus dados para acessar.' },
];

export const SplashAccessScreen: React.FC<SplashAccessScreenProps> = ({ onAuthenticated }) => {
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<'REQUEST' | 'VERIFY'>('REQUEST');

  // Request form fields
  const [fullName, setFullName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [email, setEmail] = useState('');
  const [cpf, setCpf] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Verification form fields
  const [verifyEmail, setVerifyEmail] = useState('');
  const [accessCode, setAccessCode] = useState('');

  // Network & feedback state
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [emailWasSent, setEmailWasSent] = useState<boolean | null>(null);
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Dynamic loading bar animation (0% -> 100%)
  useEffect(() => {
    if (ready) return;
    const start = performance.now();
    const duration = 3000;
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const linear = Math.min(1, elapsed / duration);
      // Smooth ease-out curve for crisp engineering boot feel
      const eased = 1 - Math.pow(1 - linear, 2.2);
      const pct = Math.round(eased * 100);
      setProgress(pct);
      if (linear < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setReady(true);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [ready]);

  const activeStep =
    [...BOOT_STEPS].reverse().find((s) => progress >= s.threshold) ?? BOOT_STEPS[0];

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setPreviewCode(null);
    setEmailWasSent(null);
    setFieldErrors({});

    const validation = validateRegistrationInput({ fullName, birthDate, email, cpf });
    if (!validation.valid) {
      setFieldErrors(validation.errors as Record<string, string>);
      setErrorMsg('Corrija os campos destacados antes de gerar o código.');
      return;
    }

    const issueStaticFallback = async () => {
      const code = await generateStaticAccessCode(validation.canonical);
      staticAccessRecords.set(validation.normalized.email, {
        code,
        name: validation.normalized.fullName,
        email: validation.normalized.email,
        maskedCpf: validation.normalized.maskedCpf,
      });
      setVerifyEmail(validation.normalized.email);
      setEmailWasSent(false);
      setPreviewCode(code);
      setAccessCode(code);
      setStatusMsg(
        'Hospedagem estática detectada (sem servidor de e-mail ativo). O código de 23 caracteres foi gerado localmente via SHA-256. Nenhum e-mail automático foi enviado — copie o código, abra no seu aplicativo de e-mail ou clique em "Entrar Agora".',
      );
    };

    setSubmitting(true);
    try {
      let resp: Response | null = null;
      try {
        resp = await fetch('/api/access/generate-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fullName, birthDate, email, cpf }),
        });
      } catch {
        resp = null;
      }

      if (!resp || shouldUseStaticFallback(resp)) {
        await issueStaticFallback();
        return;
      }

      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        fieldErrors?: Record<string, string>;
        email?: string;
        emailSent?: boolean;
        emailNotice?: string;
        previewAccessCode?: string;
      };
      if (!resp.ok || !data.ok) {
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        throw new Error(data.error || 'Falha ao gerar o código de acesso.');
      }

      const targetEmail = data.email ?? validation.normalized.email;
      setVerifyEmail(targetEmail);
      setEmailWasSent(Boolean(data.emailSent));
      setStatusMsg(data.emailNotice ?? 'Código de 23 caracteres gerado.');
      if (data.previewAccessCode) {
        setPreviewCode(data.previewAccessCode);
        setAccessCode(data.previewAccessCode);
      } else {
        setMode('VERIFY');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao comunicar com o servidor.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    const cleanEmail = verifyEmail.trim().toLowerCase();
    const formatted = formatAccessCodeInput(accessCode);
    if (!isValidEmail(cleanEmail)) {
      setErrorMsg('Informe o mesmo e-mail utilizado na geração do código.');
      return;
    }
    if (!isValidAccessCodeFormat(formatted)) {
      setErrorMsg(`O código deve possuir exatamente ${ACCESS_CODE_LENGTH} caracteres (XXXXX-XXXXX-XXXXX-XXXXX).`);
      return;
    }

    const verifyStaticFallback = () => {
      const record = staticAccessRecords.get(cleanEmail);
      if (!record || record.code !== formatted) {
        throw new Error(
          'Código inválido ou não encontrado nesta sessão estática. Gere o código na aba "Solicitar Código" primeiro.',
        );
      }
      onAuthenticated({
        token: '',
        name: record.name,
        email: record.email,
        maskedCpf: record.maskedCpf,
      });
    };

    setSubmitting(true);
    try {
      let resp: Response | null = null;
      try {
        resp = await fetch('/api/access/verify-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, accessCode: formatted }),
        });
      } catch {
        resp = null;
      }

      if (!resp || shouldUseStaticFallback(resp)) {
        verifyStaticFallback();
        return;
      }

      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        token?: string;
        user?: { name: string; email: string; maskedCpf: string };
      };
      if (!resp.ok || !data.ok || !data.token || !data.user) {
        throw new Error(data.error || 'Código inválido ou não reconhecido.');
      }
      onAuthenticated({
        token: data.token,
        name: data.user.name,
        email: data.user.email,
        maskedCpf: data.user.maskedCpf,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha na validação do código.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCode = async () => {
    if (!previewCode) return;
    try {
      await navigator.clipboard.writeText(previewCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable inside restricted iframe
    }
  };

  const mailtoHref =
    previewCode && isValidEmail(verifyEmail || email)
      ? `mailto:${encodeURIComponent(verifyEmail || email)}?subject=${encodeURIComponent('SYGMA SprinkCAD AI — Código de Acesso (23 caracteres)')}&body=${encodeURIComponent(`Olá ${fullName},\n\nSeu código pessoal de acesso ao SYGMA SprinkCAD AI é:\n\n${previewCode}\n\nSYGMA AIS — Artificial Intelligence Systems`)}`
      : undefined;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-[#160202] text-white select-none">
      {/* User-provided Splash Engineering Background */}
      <img
        src="/assets/aistudio/Splash_de_Engenharia_Contra_Inc_ndios_2b1ab6d2.png"
        alt="SYGMA SprinkCAD AI — Splash de Engenharia Contra Incêndios"
        className="absolute inset-0 w-full h-full object-cover object-center"
      />

      {/* Right-side atmospheric scrim for high-contrast access form */}
      <div
        className={`absolute inset-0 transition-opacity duration-700 ${
          ready
            ? 'bg-gradient-to-r from-black/20 via-[#140303]/70 to-[#0B0405]/92'
            : 'bg-gradient-to-t from-black/65 via-transparent to-black/15'
        }`}
      />

      {/* Main Layout */}
      <div className="relative z-10 h-full w-full flex flex-col justify-between p-5 sm:p-8">
        {/* Top Row: Skip boot button while loading */}
        <div className="flex items-center justify-end min-h-[32px]">
          {!ready && (
            <button
              onClick={() => {
                setProgress(100);
                setReady(true);
              }}
              className="px-3 py-1 rounded bg-black/55 border border-white/25 text-[11px] font-medium text-white/90 hover:bg-black/80 hover:border-white/50 cursor-pointer"
            >
              Pular carregamento
            </button>
          )}
        </div>

        {/* Center-Right Access Card (appears smoothly after dynamic boot completes) */}
        <div className="flex-1 flex items-center justify-center lg:justify-end lg:pr-8 py-4 overflow-y-auto">
          {ready && (
            <div className="w-full max-w-[440px] rounded-xl bg-[#0D0A0B]/92 backdrop-blur-md border border-[#DC2626]/45 shadow-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs font-mono text-[#FCA5A5] uppercase tracking-wider">
                    <ShieldCheck className="w-4 h-4 text-[#EF4444]" />
                    Acesso Licenciado · 23 Caracteres
                  </div>
                  <h1 className="text-lg font-bold text-white mt-1">
                    SYGMA SprinkCAD AI
                  </h1>
                  <p className="text-xs text-[#CBD5E1]">
                    Gere seu código individual a partir dos dados cadastrais e receba-o por e-mail.
                  </p>
                </div>
                <Lock className="w-5 h-5 text-[#F87171] shrink-0 mt-1" />
              </div>

              {/* Mode Switch Tabs */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-black/50 border border-white/10 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMode('REQUEST');
                    setErrorMsg(null);
                  }}
                  className={`py-2 rounded-md font-medium transition-colors cursor-pointer ${
                    mode === 'REQUEST'
                      ? 'bg-[#DC2626] text-white'
                      : 'text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  Solicitar Código
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('VERIFY');
                    setErrorMsg(null);
                  }}
                  className={`py-2 rounded-md font-medium transition-colors cursor-pointer ${
                    mode === 'VERIFY'
                      ? 'bg-[#DC2626] text-white'
                      : 'text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  Já Tenho Código
                </button>
              </div>

              {mode === 'REQUEST' ? (
                <form onSubmit={handleRequestCode} className="space-y-3 text-xs">
                  <label className="block space-y-1">
                    <span className="text-[#E2E8F0] font-medium">Nome Completo</span>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ex.: João Carlos da Silva"
                      autoComplete="name"
                      className="w-full px-3 py-2 rounded-md bg-black/60 border border-white/20 focus:border-[#EF4444] focus:outline-none text-white placeholder:text-white/35"
                    />
                    {fieldErrors.fullName && (
                      <span className="text-[11px] text-[#FCA5A5]">{fieldErrors.fullName}</span>
                    )}
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-[#E2E8F0] font-medium">Data de Nascimento</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={birthDate}
                        onChange={(e) => setBirthDate(formatBirthDateInput(e.target.value))}
                        placeholder="DD/MM/AAAA"
                        maxLength={10}
                        className="w-full px-3 py-2 rounded-md bg-black/60 border border-white/20 focus:border-[#EF4444] focus:outline-none font-mono text-white placeholder:text-white/35"
                      />
                      {fieldErrors.birthDate && (
                        <span className="text-[11px] text-[#FCA5A5]">{fieldErrors.birthDate}</span>
                      )}
                    </label>

                    <label className="block space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[#E2E8F0] font-medium">CPF</span>
                        {cpf.length === 14 && (
                          <span
                            className={`text-[10px] font-mono ${
                              isValidCpf(cpf) ? 'text-[#34D399]' : 'text-[#FCA5A5]'
                            }`}
                          >
                            {isValidCpf(cpf) ? 'OK' : 'Inválido'}
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={cpf}
                        onChange={(e) => setCpf(formatCpfInput(e.target.value))}
                        placeholder="XXX.XXX.XXX-XX"
                        maxLength={14}
                        className="w-full px-3 py-2 rounded-md bg-black/60 border border-white/20 focus:border-[#EF4444] focus:outline-none font-mono text-white placeholder:text-white/35"
                      />
                      {fieldErrors.cpf && (
                        <span className="text-[11px] text-[#FCA5A5]">{fieldErrors.cpf}</span>
                      )}
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-[#E2E8F0] font-medium">E-mail (recebimento do código)</span>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="engenheiro@empresa.com.br"
                      autoComplete="email"
                      className="w-full px-3 py-2 rounded-md bg-black/60 border border-white/20 focus:border-[#EF4444] focus:outline-none text-white placeholder:text-white/35"
                    />
                    {fieldErrors.email && (
                      <span className="text-[11px] text-[#FCA5A5]">{fieldErrors.email}</span>
                    )}
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-md bg-gradient-to-r from-[#B91C1C] to-[#DC2626] hover:from-[#DC2626] hover:to-[#EF4444] text-xs font-semibold text-white shadow-lg disabled:opacity-60 cursor-pointer"
                  >
                    <Mail className="w-4 h-4" />
                    {submitting
                      ? 'Gerando e enviando...'
                      : 'Gerar Código (23 carac.) e Enviar E-mail'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyCode} className="space-y-3 text-xs">
                  <label className="block space-y-1">
                    <span className="text-[#E2E8F0] font-medium">E-mail Cadastrado</span>
                    <input
                      type="email"
                      value={verifyEmail}
                      onChange={(e) => setVerifyEmail(e.target.value)}
                      placeholder="engenheiro@empresa.com.br"
                      autoComplete="email"
                      className="w-full px-3 py-2 rounded-md bg-black/60 border border-white/20 focus:border-[#EF4444] focus:outline-none text-white placeholder:text-white/35"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[#E2E8F0] font-medium">Código de Acesso</span>
                      <span className="font-mono text-[10px] text-[#94A3B8]">
                        {accessCode.length}/{ACCESS_CODE_LENGTH}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={accessCode}
                      onChange={(e) => setAccessCode(formatAccessCodeInput(e.target.value))}
                      placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
                      maxLength={ACCESS_CODE_LENGTH}
                      className="w-full px-3 py-2.5 rounded-md bg-black/70 border border-white/25 focus:border-[#EF4444] focus:outline-none font-mono text-sm tracking-wider text-center text-white placeholder:text-white/30"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-md bg-gradient-to-r from-[#059669] to-[#10B981] hover:from-[#10B981] hover:to-[#34D399] text-xs font-semibold text-[#052E16] shadow-lg disabled:opacity-60 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    {submitting ? 'Validando acesso...' : 'Validar Código e Acessar Sistema'}
                  </button>
                </form>
              )}

              {/* Honest Email Delivery Result & Preview Code Fallback */}
              {statusMsg && (
                <div
                  className={`p-3 rounded-lg border text-xs space-y-2 ${
                    emailWasSent
                      ? 'bg-[#052E16]/80 border-[#10B981]/60 text-[#A7F3D0]'
                      : 'bg-[#451A03]/80 border-[#F59E0B]/60 text-[#FDE68A]'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {emailWasSent ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#34D399]" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#FBBF24]" />
                    )}
                    <span>{statusMsg}</span>
                  </div>

                  {previewCode && (
                    <div className="space-y-2 pt-1">
                      <div className="px-3 py-2 rounded bg-black/70 border border-[#F59E0B]/40 font-mono text-sm tracking-wider text-center text-white select-all">
                        {previewCode}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleCopyCode}
                          className="flex items-center gap-1 px-2.5 py-1 rounded bg-black/60 border border-white/20 text-[11px] text-white hover:bg-black cursor-pointer"
                        >
                          <Copy className="w-3 h-3" /> {copied ? 'Copiado!' : 'Copiar'}
                        </button>
                        {mailtoHref && (
                          <a
                            href={mailtoHref}
                            className="flex items-center gap-1 px-2.5 py-1 rounded bg-black/60 border border-white/20 text-[11px] text-[#FDE68A] hover:bg-black"
                          >
                            <ExternalLink className="w-3 h-3" /> Abrir no E-mail
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleVerifyCode()}
                          disabled={submitting}
                          className="ml-auto flex items-center gap-1 px-3 py-1 rounded bg-[#10B981] text-[#052E16] text-[11px] font-semibold hover:bg-[#34D399] cursor-pointer"
                        >
                          Entrar Agora <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {errorMsg && (
                <div className="p-2.5 rounded-lg bg-[#450A0A]/90 border border-[#EF4444]/70 text-xs text-[#FECACA] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#F87171]" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="pt-2 border-t border-white/10 text-[10px] text-[#94A3B8] flex items-center justify-between gap-2">
                <span>CPF validado (Mód. 11) · HMAC-SHA256 / SHA-256</span>
                <span className="font-mono">Formato: 5-5-5-5 (23)</span>
              </div>
            </div>
          )}
        </div>

        {/* Dynamic Loading Bar Over Bottom-Left Baked Bar */}
        <div className="relative -mx-5 -mb-5 sm:-mx-8 sm:-mb-8 px-5 sm:px-8 pt-3 pb-4 bg-gradient-to-t from-[#130101] via-[#130101]/96 to-transparent">
          <div className="max-w-xl space-y-1.5">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="font-medium text-white drop-shadow truncate">
                {activeStep.label}
              </span>
              <span className="font-mono tabular-nums text-[#FCA5A5] font-semibold shrink-0">
                {progress}%
              </span>
            </div>
            <div className="w-full h-3.5 rounded-full bg-[#1F0404] border border-white/55 overflow-hidden shadow-inner p-[1px]">
              <div
                className="h-full rounded-full transition-[width] duration-150 ease-out relative overflow-hidden"
                style={{
                  width: `${progress}%`,
                  background:
                    progress >= 100
                      ? 'linear-gradient(90deg, #dc2626 0%, #ef4444 60%, #fbbf24 100%)'
                      : 'linear-gradient(90deg, #991b1b 0%, #dc2626 55%, #f97316 100%)',
                }}
              >
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent animate-pulse" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
