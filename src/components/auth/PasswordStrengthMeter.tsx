interface PasswordStrengthMeterProps {
  password: string;
}

type StrengthLevel = 0 | 1 | 2 | 3 | 4;

interface StrengthEvaluation {
  level: StrengthLevel;
  label: 'Weak' | 'Fair' | 'Good' | 'Strong';
  barColor: string;
  textColor: string;
  hint: string;
}

function evaluatePassword(password: string): StrengthEvaluation {
  if (!password) {
    return {
      level: 0,
      label: 'Weak',
      barColor: 'bg-line',
      textColor: 'text-muted',
      hint: 'Use 8+ chars with upper, lower, number & symbol',
    };
  }

  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  if (password.length < 6 || score <= 1) {
    return {
      level: 1,
      label: 'Weak',
      barColor: 'bg-bear',
      textColor: 'text-bear',
      hint: 'Too short — add numbers, uppercase & symbols',
    };
  }
  if (score === 2) {
    return {
      level: 2,
      label: 'Fair',
      barColor: 'bg-cyan',
      textColor: 'text-cyan-500 dark:text-cyan-300',
      hint: 'Add a symbol or mix uppercase & lowercase',
    };
  }
  if (score === 3 || score === 4) {
    return {
      level: 3,
      label: 'Good',
      barColor: 'bg-brand',
      textColor: 'text-brand',
      hint: 'Good — 12+ characters makes it even stronger',
    };
  }
  return {
    level: 4,
    label: 'Strong',
    barColor: 'bg-bull',
    textColor: 'text-bull',
    hint: 'Strong institutional-grade password',
  };
}

export function PasswordStrengthMeter({ password }: PasswordStrengthMeterProps) {
  const { level, label, barColor, textColor, hint } = evaluatePassword(password);

  if (!password) return null;

  return (
    <div className="mt-1.5 space-y-1.5">
      <div className="grid grid-cols-4 gap-1.5" aria-label={`Password strength: ${label}`}>
        {[1, 2, 3, 4].map((bar) => (
          <div
            key={bar}
            className={`h-1.5 rounded-full transition-colors duration-200 ${
              bar <= level ? barColor : 'bg-line/70'
            }`}
          />
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-muted">{hint}</span>
        <span className={`shrink-0 font-semibold ${textColor}`}>{label}</span>
      </div>
    </div>
  );
}
