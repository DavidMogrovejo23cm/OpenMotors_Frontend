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
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#FDF2F2] dark:bg-[#C81E2B]/15 border border-[#F5C2C7] dark:border-[#C81E2B]/30 flex items-center justify-center shrink-0">
            <Shield size={22} className="text-[#C81E2B] dark:text-red-400" />
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Al usar <strong className="text-slate-900 dark:text-white">OpenMotors</strong> confirmas haber leído las condiciones principales de privacidad y servicio:
          </p>
        </div>

        <ul className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.03] p-3.5 space-y-2.5">
          {PUNTOS.map((punto, i) => (
            <li key={i} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-snug">
              <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>{punto}</span>
            </li>
          ))}
        </ul>

        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Al continuar aceptas nuestra{' '}
          <Link
            to="/privacidad"
            target="_blank"
            rel="noreferrer"
            className="text-[#C81E2B] dark:text-red-400 font-semibold underline underline-offset-2"
          >
            Política de Privacidad
          </Link>
          {' '}y los{' '}
          <Link
            to="/terminos"
            target="_blank"
            rel="noreferrer"
            className="text-[#C81E2B] dark:text-red-400 font-semibold underline underline-offset-2"
          >
            Términos de Uso
          </Link>
          {' '}conforme a la normativa ecuatoriana (LOPDP · SRI).
        </p>

        <p className="text-center text-[11px] text-slate-400 dark:text-slate-500">
          Solo se muestra una vez · OpenMotors · Ecuador
        </p>
      </div>
    </Modal>
  );
}
