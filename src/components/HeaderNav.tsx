import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { motion, useScroll, useSpring } from 'motion/react';
import { BUSINESS_INFO } from '../data/catalog';
import { BrandMark } from './BrandMark';

interface HeaderNavProps {
  onNavigateSchedule: () => void;
}

const NAV_LINKS = [
  { href: '#servicos', label: 'Serviços' },
  { href: '#portfolio', label: 'Portfólio' },
  { href: '#depoimentos', label: 'Depoimentos' },
  { href: '#agendamento', label: 'Agendamento' },
];

export const HeaderNav: React.FC<HeaderNavProps> = ({ onNavigateSchedule }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 32,
    restDelta: 0.001,
  });

  const handleMobileAction = () => {
    setMobileMenuOpen(false);
    onNavigateSchedule();
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <motion.div
        style={{ scaleX }}
        aria-hidden="true"
        className="absolute bottom-0 left-0 right-0 h-[2px] origin-left bg-gradient-to-r from-[#0B3B75] via-[#0284C7] to-brand-lime"
      />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 lg:gap-8">
        {/* Zone 1: Single-line Brand wordmark */}
        <a
          href="#topo"
          className="flex min-w-0 flex-1 items-center gap-2.5 text-lg font-bold tracking-tight text-[#0B3B75] focus-visible:outline-2 focus-visible:outline-sky-600 focus-visible:outline-offset-4 rounded"
        >
          <BrandMark className="h-11 w-11 shrink-0" />
          <span className="min-w-0 truncate font-display text-base font-bold leading-tight md:text-lg">
            <span className="block">{BUSINESS_INFO.brandName}</span>
            <span className="block truncate text-[10px] font-semibold uppercase text-[#087487]">
              Refrigeração e Climatização
            </span>
          </span>
        </a>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Navegação principal"
          className="hidden lg:flex items-center gap-4 xl:gap-6 text-sm font-medium text-slate-600"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="hover:text-[#0B3B75] hover:underline underline-offset-4 decoration-sky-600/60 transition-colors whitespace-nowrap shrink-0 py-1 focus-visible:outline-2 focus-visible:outline-sky-600 focus-visible:outline-offset-4 rounded"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onNavigateSchedule}
            className="hidden lg:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-[#0B3B75] hover:bg-[#092E5C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-600 focus-visible:outline-offset-2"
          >
            Agendar contato
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
            aria-expanded={mobileMenuOpen}
            className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2.5 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-[#0B3B75] rounded-lg"
            >
              {link.label}
            </a>
          ))}
          <button
            type="button"
            onClick={handleMobileAction}
            className="w-full mt-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#0B3B75] hover:bg-[#092E5C] rounded-lg transition-colors cursor-pointer"
          >
            Agendar contato
          </button>
        </div>
      )}
    </header>
  );
};
