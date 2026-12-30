import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  Pause,
  PhoneCall,
  Play,
  Snowflake,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { motion, useScroll, useTransform } from 'motion/react';
import { BUSINESS_INFO } from '../data/catalog';
import { buildWhatsAppLink } from '../lib/scheduleUtils';

interface HeroSectionProps {
  onScheduleClick: () => void;
  onSelectService?: (service: string) => void;
}

const HERO_VIDEO_PATH = '/assets/infinity-02.mp4';

const QUICK_SPECIALTIES = [
  { label: 'Instalação', service: 'Instalação' },
  { label: 'Manutenção', service: 'Manutenção' },
  { label: 'Limpeza', service: 'Limpeza' },
  { label: 'Câmaras Frias', service: 'Câmaras Frias' },
  { label: 'Infraestruturas', service: 'Infraestruturas' },
  { label: 'Geladeiras Industriais', service: 'Geladeiras Industriais' },
];

const TRUST_BENEFITS = [
  'Avaliação técnica personalizada',
  'Serviço Ágil e de Qualidade',
  'Eficiência Energética',
  'Garantia do Serviço',
];

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  onScheduleClick,
  onSelectService,
}) => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const videoContainerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pausedByScrollRef = useRef(false);

  const [videoFailed, setVideoFailed] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // Scroll-linked parallax depth on Hero columns
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  });
  const textParallaxY = useTransform(scrollYProgress, [0, 1], [0, -34]);
  const videoParallaxY = useTransform(scrollYProgress, [0, 1], [0, 40]);
  const videoScale = useTransform(scrollYProgress, [0, 1], [1, 0.975]);

  // Auto-pause video when scrolled out of viewport and resume when scrolled back
  useEffect(() => {
    const container = videoContainerRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        const video = videoRef.current;
        if (!entry || !video) return;

        if (entry.isIntersecting) {
          if (pausedByScrollRef.current) {
            pausedByScrollRef.current = false;
            void video.play().catch(() => {});
          }
        } else if (!video.paused) {
          pausedByScrollRef.current = true;
          video.pause();
        }
      },
      { threshold: 0.25 }
    );

    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const togglePlayPause = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      pausedByScrollRef.current = false;
      void video.play().catch(() => {});
    } else {
      pausedByScrollRef.current = false;
      video.pause();
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
      if (!nextMuted && videoRef.current.paused) {
        pausedByScrollRef.current = false;
        void videoRef.current.play().catch(() => {});
      }
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const video = videoRef.current;
    if (!video || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    video.currentTime = ratio * duration;
    setCurrentTime(video.currentTime);
  };

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const whatsappUrl = buildWhatsAppLink(
    BUSINESS_INFO.whatsappRaw,
    `Olá ${BUSINESS_INFO.brandName}! Gostaria de agendar um contato técnico.`
  );

  return (
    <section
      id="topo"
      ref={sectionRef}
      className="relative bg-white border-b border-slate-200 overflow-hidden"
    >
      {/* Subtle architectural dot-grid background for visual precision */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(#0B3B7514_1px,transparent_1px)] [background-size:22px_22px]"
      />

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-7 pb-10 lg:pt-14 lg:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
          {/* Left column: Clear visual focus & value proposition */}
          <motion.div
            style={{ y: textParallaxY }}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6 flex flex-col justify-between py-2"
          >
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-[#f0f8e9] border border-[#cde5b7] text-xs font-semibold text-[#345c18] mb-3">
                <Snowflake className="w-3.5 h-3.5 text-brand-green" />
                <span>{BUSINESS_INFO.region}</span>
              </div>

              <h1
                className="font-display text-[2.4rem] font-bold leading-[1.08] text-[#0B172A] sm:text-5xl lg:text-6xl"
              >
                Infinity AR
                <span className="mt-1 block text-xl font-semibold text-[#0B3B75] sm:text-2xl">
                  Refrigeração e Climatização
                </span>
              </h1>

              <p className="mt-4 mb-5 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-lg">
                Instalação, manutenção e limpeza de ar-condicionado para residências,
                empresas e condomínios em Uberlândia e região.
              </p>

              {/* Interactive quick specialty focus selectors */}
              <div className="mb-5">
                <p className="text-xs font-semibold uppercase text-slate-500 mb-2">
                  Especialidades
                </p>
                <div className="flex flex-wrap gap-2">
                  {QUICK_SPECIALTIES.map((spec) => (
                    <button
                      key={spec.label}
                      type="button"
                      onClick={() =>
                        onSelectService ? onSelectService(spec.service) : onScheduleClick()
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-[#f0f8e9] hover:text-[#345c18] border border-slate-200 hover:border-[#a8d483] rounded-md transition-colors cursor-pointer"
                    >
                      <Snowflake className="w-3 h-3 text-brand-green shrink-0" />
                      <span>{spec.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Primary conversion focus */}
            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <button
                type="button"
                onClick={onScheduleClick}
                className="inline-flex items-center gap-2.5 px-6 py-3.5 text-sm sm:text-base font-semibold text-white bg-[#0B3B75] hover:bg-[#092E5C] rounded-lg shadow-md shadow-[#0B3B75]/20 hover:shadow-lg hover:-translate-y-0.5 transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-600 focus-visible:outline-offset-2"
              >
                <Calendar className="w-4 h-4 shrink-0" />
                <span>Agendar contato técnico</span>
              </button>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-3.5 text-sm font-semibold text-[#345c18] hover:text-[#294b13] bg-[#f0f8e9] border border-[#cde5b7] hover:border-brand-green rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <PhoneCall className="w-4 h-4 text-brand-green shrink-0" />
                <span>WhatsApp {BUSINESS_INFO.whatsappDisplay}</span>
              </a>
            </div>
          </motion.div>

          {/* Right column: Custom non-downloadable video showcase with counter-parallax */}
          <motion.div
            ref={videoContainerRef}
            style={{ y: videoParallaxY, scale: videoScale }}
            initial={{ opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6 flex flex-col rounded-lg overflow-hidden border border-[#bad7d2] bg-[#0d3548] shadow-lg shadow-[#0B3B75]/10"
          >
            <div className="relative grid h-[300px] w-full grid-cols-2 overflow-hidden bg-[#123d50] sm:h-[380px] lg:h-[420px]">
              <div className="relative flex min-w-0 items-center justify-center overflow-hidden bg-[#0c2838]">
              {!videoFailed ? (
                <>
                  <video
                    ref={videoRef}
                    src={HERO_VIDEO_PATH}
                    autoPlay
                    muted={isMuted}
                    loop
                    playsInline
                    preload="metadata"
                    controlsList="nodownload noplaybackrate"
                    disablePictureInPicture
                    onContextMenu={(e) => e.preventDefault()}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onLoadedMetadata={(e) =>
                      setDuration(e.currentTarget.duration || 0)
                    }
                    onTimeUpdate={(e) =>
                      setCurrentTime(e.currentTarget.currentTime || 0)
                    }
                    onClick={togglePlayPause}
                    onError={() => setVideoFailed(true)}
                    aria-label={`Vídeo de limpeza de ar-condicionado da ${BUSINESS_INFO.brandName}`}
                    className="h-full w-full object-contain cursor-pointer select-none"
                  />

                  {/* Centered play overlay only when paused */}
                  {!isPlaying && (
                    <button
                      type="button"
                      onClick={togglePlayPause}
                      aria-label="Reproduzir vídeo"
                      className="absolute inset-0 m-auto w-14 h-14 flex items-center justify-center rounded-xl bg-[#0B3B75]/90 hover:bg-[#0284C7] text-white border border-sky-400/50 shadow-lg transition-colors cursor-pointer z-20"
                    >
                      <Play className="w-6 h-6 ml-0.5" />
                    </button>
                  )}
                </>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#0B3B75] via-slate-900 to-sky-900 text-white">
                  <Snowflake className="w-12 h-12 text-sky-400 mb-3" />
                  <p className="font-display text-lg font-semibold">
                    {BUSINESS_INFO.fullName}
                  </p>
                  <p className="text-sm text-slate-300 mt-1">
                    Instalação, manutenção e refrigeração industrial
                  </p>
                </div>
              )}
              </div>
              <div className="flex min-w-0 flex-col justify-center px-4 text-white sm:px-7">
                <span className="mb-4 h-1 w-12 rounded-full bg-brand-lime" />
                <p className="text-xs font-bold uppercase text-[#b8df79]">Infinity AR em ação</p>
                <p className="mt-3 font-display text-lg font-bold leading-tight sm:text-2xl">
                  Cuidado com o seu ar.
                </p>
                <p className="mt-3 text-xs leading-relaxed text-[#d3e6e5] sm:text-sm">
                  Atendimento em Uberlândia e região.
                </p>
              </div>
            </div>

            {/* Custom sleek control strip (zero download option, never obscures subtitles) */}
            {!videoFailed && (
              <div className="bg-[#081222] border-t border-slate-800 px-3 sm:px-4 py-2.5 flex flex-wrap items-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={isPlaying ? 'Pausar vídeo' : 'Reproduzir vídeo'}
                  className="w-8 h-8 rounded-md bg-slate-800/80 hover:bg-[#0B3B75] text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5 ml-0.5" />
                  )}
                </button>

                <div
                  role="slider"
                  tabIndex={0}
                  aria-label="Progresso do vídeo"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(duration)}
                  aria-valuenow={Math.round(currentTime)}
                  onClick={handleSeek}
                  className="flex-1 min-w-[96px] h-2 bg-slate-800 rounded-sm overflow-hidden cursor-pointer relative group"
                >
                  <div
                    style={{ width: `${progressPercent}%` }}
                    className="h-full bg-gradient-to-r from-[#0284C7] to-brand-lime transition-[width] duration-100"
                  />
                </div>

                <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                  {formatSeconds(currentTime)} / {formatSeconds(duration)}
                </span>

                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Ativar som do vídeo' : 'Silenciar vídeo'}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-800/90 hover:bg-[#0B3B75] border border-slate-700 rounded-md transition-colors shrink-0 cursor-pointer"
                >
                  {isMuted ? (
                    <>
                      <VolumeX className="w-3.5 h-3.5 text-sky-300" />
                      <span className="hidden sm:inline">Ativar som</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5 text-sky-300" />
                      <span className="hidden sm:inline">Som ativo</span>
                    </>
                  )}
                </button>
              </div>
            )}

          </motion.div>
        </div>

        {/* Clean 4-column customer benefit strip */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-10 pt-8 border-t border-slate-200"
        >
          {TRUST_BENEFITS.map((benefit) => (
            <div key={benefit} className="flex items-center gap-2.5">
              <Check className="w-4 h-4 text-brand-green shrink-0" />
              <span className="text-sm font-semibold text-[#0B3B75]">{benefit}</span>
            </div>
          ))}
        </motion.div>
      </div>
    </section>
  );
};
