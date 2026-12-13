'use client'
import { usePrefs } from '@/lib/prefs'

/** La base no respondió: NO es que el panel no exista */
export function SinConexion({ onReintentar }: { onReintentar: () => void }) {
  const { tr: t } = usePrefs()
  return (
    <div className="min-h-dvh flex items-center justify-center px-4">
      <div className="glass rounded-3xl p-10 w-full max-w-sm text-center animate-in" role="alert">
        <p className="text-4xl mb-4">✦</p>
        <h1 className="serif text-2xl font-semibold" style={{ color: 'var(--ink)' }}>
          {t('No pudimos conectar', 'We could not connect')}
        </h1>
        <p className="text-sm mt-2" style={{ color: 'var(--muted)' }}>
          {t('Tu información está a salvo. Revisa tu internet e intenta de nuevo.', 'Your information is safe. Check your connection and try again.')}
        </p>
        <button
          type="button"
          onClick={onReintentar}
          className="mt-6 px-6 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 active:scale-95"
          style={{ color: 'var(--gold-t)', border: '1px solid var(--gold-t)' }}
        >
          {t('Intentar de nuevo', 'Try again')}
        </button>
      </div>
    </div>
  )
}
