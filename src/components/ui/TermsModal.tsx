import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Shield, CheckCircle2 } from 'lucide-react';
import Modal from './Modal';
import Button from './Button';

const STORAGE_KEY = 'gm_terms_v1';

function acceptTerms() {
  try {
    localStorage.setItem(STORAGE_KEY, 'accepted');
  } catch {
    // Algunos navegadores móviles en modo privado restringen localStorage
  }
}

const PUNTOS = [
  'Gestionamos tus datos de taller conforme a la Ley LOPDP del Ecuador.',
  'Tus datos (clientes, vehículos, órdenes) son privados y solo visibles para el personal autorizado.',
  'La información de facturación se conserva según normativa SRI Ecuador.',
  'Puedes solicitar la eliminación de tu cuenta y datos en cualquier momento.',
  'El servicio se presta bajo los Términos de Uso de OpenMotors.',
];

interface Props {
  onAccept: () => void;
}

export default function TermsModal({ onAccept }: Props) {
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 250);
    return () => clearTimeout(t);
  }, []);

  const handleAccept = () => {
    if (saving) return;
    setSaving(true);
    acceptTerms();
    setVisible(false);
    onAccept();
  };

  return (
    <Modal
      open={visible}
      onClose={() => {}}
      dismissible={false}
      size="md"
      title="Términos del servicio"
      description="Antes de continuar, por favor revisa y acepta los términos de uso de OpenMotors."
      footer={
        <Button
          type="button"
          variant="primary"
          size="lg"
          loading={saving}
          icon={<CheckCircle2 size={17} />}
          onClick={handleAccept}
          className="w-full min-h-[46px]"
        >
          Acepto los términos y condiciones
        </Button>
      }
    >
      <div className="space-y-4 [@media(max-height:500px)]:space-y-2.5">
        <div className="flex items-center gap-3 [@media(max-height:500px)]:gap-2">
          <div className="w-11 h-11 [@media(max-height:500px)]:w-8 [@media(max-height:500px)]:h-8 rounded-xl bg-[#FDF2F2] dark:bg-[#C81E2B]/15 border border-[#F5C2C7] dark:border-[#C81E2B]/30 flex items-center justify-center shrink-0">
            <Shield size={22} className="text-[#C81E2B] dark:text-red-400 [@media(max-height:500px)]:w-4 [@media(max-height:500px)]:h-4" />
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed [@media(max-height:500px)]:leading-snug">
            Al usar <strong className="text-slate-900 dark:text-white">OpenMotors</strong> confirmas haber leído las condiciones principales de privacidad y servicio:
          </p>
        </div>

        <ul className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.03] p-3.5 space-y-2.5 [@media(max-height:500px)]:p-2.5 [@media(max-height:500px)]:space-y-1.5">
          {PUNTOS.map((punto, i) => (
            <li key={i} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-snug">
              <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>{punto}</span>
            </li>
          ))}
        </ul>

        <div className="space-y-2">
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Al continuar aceptas nuestra normativa ecuatoriana (LOPDP · SRI):
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/privacidad"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center min-h-[44px] px-3.5 py-2 rounded-full border border-[#F5C2C7] dark:border-[#C81E2B]/35 bg-[#FDF2F2] dark:bg-[#C81E2B]/15 text-xs font-semibold text-[#C81E2B] dark:text-red-300 hover:bg-[#FCE4E6] dark:hover:bg-[#C81E2B]/25 transition-colors"
            >
              Política de Privacidad
            </Link>
            <Link
              to="/terminos"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center min-h-[44px] px-3.5 py-2 rounded-full border border-[#F5C2C7] dark:border-[#C81E2B]/35 bg-[#FDF2F2] dark:bg-[#C81E2B]/15 text-xs font-semibold text-[#C81E2B] dark:text-red-300 hover:bg-[#FCE4E6] dark:hover:bg-[#C81E2B]/25 transition-colors"
            >
              Términos de Uso
            </Link>
          </div>
        </div>

        <p className="text-center text-[11px] text-slate-500 dark:text-slate-400 [@media(max-height:500px)]:hidden">
          Solo se muestra una vez · OpenMotors · Ecuador
        </p>
      </div>
    </Modal>
  );
}
