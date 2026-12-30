import React from 'react';
import {
  ArrowRight,
  Layers,
  Sparkles,
  Snowflake,
  ThermometerSnowflake,
  Wind,
  Wrench,
} from 'lucide-react';
import { motion } from 'motion/react';
import { CORE_CAPABILITIES } from '../data/catalog';

interface ServicesCatalogProps {
  onSelectService: (service: string) => void;
}

const CAPABILITY_ICONS: Record<string, React.ReactNode> = {
  '01': <Wind className="w-5 h-5" />,
  '02': <Wrench className="w-5 h-5" />,
  '03': <Snowflake className="w-5 h-5" />,
  '04': <Layers className="w-5 h-5" />,
  '05': <ThermometerSnowflake className="w-5 h-5" />,
  '06': <Sparkles className="w-5 h-5" />,
};

export const ServicesCatalog: React.FC<ServicesCatalogProps> = ({
  onSelectService,
}) => {
  return (
    <section id="servicos" className="py-16 lg:py-22 bg-slate-50 border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 32 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="max-w-2xl mb-10"
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0284C7] mb-2">
            Especialidades Técnicas
          </p>
          <h2
            className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-[#0B172A] tracking-tight"
            style={{ textWrap: 'balance' }}
          >
            Instalação, manutenção e refrigeração industrial
          </h2>
          <p className="text-slate-600 mt-3 leading-relaxed">
            Atuação em instalação, manutenção, câmaras frias, infraestruturas e geladeiras
            industriais no Triângulo Mineiro.
          </p>
        </motion.div>

        {/* Asymmetric Bento Grid with focal hierarchy & scroll reveal */}
        <div className="grid grid-cols-1 md:grid-cols-6 gap-5">
          {CORE_CAPABILITIES.map((cap, idx) => {
            const isPrimary = idx < 2;
            const colSpan = isPrimary ? 'md:col-span-3' : 'md:col-span-2';
            return (
              <motion.article
                key={cap.number}
                initial={{ opacity: 0, y: 40, scale: 0.97 }}
                whileInView={{ opacity: 1, y: 0, scale: 1 }}
                viewport={{ once: true, amount: 0.14 }}
                transition={{
                  duration: 0.52,
                  delay: Math.min(idx * 0.09, 0.36),
                  ease: [0.22, 1, 0.36, 1],
                }}
                className={`${colSpan} group bg-white border border-slate-200 ${
                  isPrimary ? 'border-t-2 border-t-[#0284C7]' : ''
                } rounded-xl p-6 flex flex-col justify-between hover:border-sky-400 hover:-translate-y-1 hover:shadow-md hover:shadow-[#0B3B75]/6 transition-all`}
              >
                <div>
                  <div className="flex items-center justify-between gap-4 mb-4">
                    <div className="w-10 h-10 rounded-lg bg-sky-50 border border-sky-100 text-[#0B3B75] flex items-center justify-center group-hover:bg-[#0B3B75] group-hover:text-white transition-colors">
                      {CAPABILITY_ICONS[cap.number] || <Snowflake className="w-5 h-5" />}
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-xs font-semibold text-[#0284C7] tabular-nums block">
                        {cap.number}
                      </span>
                      <span className="text-xs text-slate-500">{cap.subtitle}</span>
                    </div>
                  </div>
                  <h3 className="font-display text-lg sm:text-xl font-bold text-[#0B172A] mb-2">
                    {cap.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed mb-4">
                    {cap.description}
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-100 flex flex-col gap-3">
                  <p className="text-xs font-mono text-slate-500">{cap.specs}</p>
                  <button
                    type="button"
                    onClick={() => onSelectService(cap.serviceKey)}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0B3B75] hover:text-[#0284C7] transition-colors w-fit cursor-pointer"
                  >
                    <span>Agendar {cap.title.split(' ')[0].toLowerCase()}</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </button>
                </div>
              </motion.article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
