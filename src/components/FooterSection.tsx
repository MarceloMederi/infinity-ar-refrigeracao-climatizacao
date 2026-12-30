import React from 'react';
import { Instagram, MapPin, Phone } from 'lucide-react';
import { BUSINESS_INFO } from '../data/catalog';
import { buildWhatsAppLink } from '../lib/scheduleUtils';
import { BrandMark } from './BrandMark';

export const FooterSection: React.FC = () => {
  const whatsappUrl = buildWhatsAppLink(
    BUSINESS_INFO.whatsappRaw,
    `Olá ${BUSINESS_INFO.brandName}! Gostaria de falar com um técnico especialista.`
  );

  return (
    <footer className="bg-[#0B172A] text-slate-300 border-t border-slate-800">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-10 border-b border-slate-800">
          <div className="md:col-span-5 space-y-3">
            <div className="flex items-center gap-3 text-white">
              <BrandMark className="h-10 w-10" />
              <span className="font-display text-lg font-bold">{BUSINESS_INFO.fullName}</span>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed max-w-md">
              Instalação, manutenção, câmaras frias, infraestruturas e geladeiras industriais
              no Triângulo Mineiro.
            </p>
          </div>

          <div className="md:col-span-3 space-y-2.5 text-sm">
            <p className="font-semibold text-white">Navegação</p>
            <ul className="space-y-2 text-slate-400">
              <li>
                <a href="#servicos" className="hover:text-white transition-colors">
                  Serviços Especializados
                </a>
              </li>
              <li>
                <a href="#portfolio" className="hover:text-white transition-colors">
                  Portfólio de Obras
                </a>
              </li>
              <li>
                <a href="#depoimentos" className="hover:text-white transition-colors">
                  Depoimentos
                </a>
              </li>
              <li>
                <a href="#agendamento" className="hover:text-white transition-colors">
                  Agendar contato técnico
                </a>
              </li>
              <li>
                <a href="/privacidade" className="hover:text-white transition-colors">
                  Aviso de Privacidade
                </a>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-2.5 text-sm">
            <p className="font-semibold text-white">Atendimento Direto</p>
            <ul className="space-y-2.5 text-slate-400">
              <li className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-sky-400 shrink-0" />
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white transition-colors font-mono tabular-nums"
                >
                  WhatsApp {BUSINESS_INFO.whatsappDisplay}
                </a>
              </li>
              <li className="flex items-center gap-2">
                <Instagram className="w-4 h-4 text-sky-400 shrink-0" />
                <a
                  href={BUSINESS_INFO.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white transition-colors underline-offset-4 hover:underline"
                >
                  {BUSINESS_INFO.instagramHandle}
                </a>
              </li>
              <li className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-sky-400 shrink-0" />
                <span>{BUSINESS_INFO.region}</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>
            © {new Date().getFullYear()} {BUSINESS_INFO.fullName}. Todos os direitos
            reservados.
          </p>
          <p>Atendimento técnico de segunda a sábado · 08:00 às 18:00</p>
        </div>
      </div>
    </footer>
  );
};
