import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Instagram, MapPin, Pause, Play, Quote, Volume2, VolumeX } from 'lucide-react';
import { motion } from 'motion/react';
import { BUSINESS_INFO } from '../data/catalog';

interface PortfolioTestimonialsProps {
  onScheduleSimilar: (serviceHint: string, modelHint: string) => void;
}

const VIDEOS = [
  {
    src: '/assets/infinity-01.mp4',
    label: '01 / Cuidado com o ar',
    title: 'A importância da limpeza',
    description: 'O acúmulo de sujeira no ar-condicionado merece atenção.',
  },
  {
    src: '/assets/infinity-02.mp4',
    label: '02 / Na prática',
    title: 'Higienização em andamento',
    description: 'Um olhar de perto sobre o cuidado com o equipamento.',
  },
];

function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

const COMMENTS = [
  { handle: '@raianesouza.pj', quote: 'O melhor de Uberlândia' },
  { handle: '@faaquare', quote: 'O melhor técnico da região!' },
  { handle: '@juliomedeiros.lopes', quote: 'Realmente o serviço é de qualidade. Muita experiência e cuidado com os clientes.' },
];

const TESTIMONIALS = [
  {
    name: 'Marcelo Medeiros',
    service: 'Instalação de ar-condicionado',
    quote: 'Excelente serviço! A Infinity AR demonstrou muito profissionalismo desde o atendimento até a conclusão da instalação. Equipe cuidadosa, organizada e comprometida com a qualidade. Serviço feito com responsabilidade e segurança. Recomendo!',
  },
  {
    name: 'Luciavania Francisca',
    service: 'Câmaras frias',
    quote: 'Um serviço que exige confiança e responsabilidade! A Infinity AR demonstrou conhecimento técnico e muita atenção durante o atendimento. É tranquilizador contar com profissionais que entendem a importância de manter os equipamentos funcionando corretamente.',
  },
  {
    name: 'Jose Rosa',
    service: 'Geladeiras industriais',
    quote: 'Gostei muito do atendimento da Infinity AR. Profissionais comprometidos, pontuais e cuidadosos na manutenção dos equipamentos. Serviço realizado com atenção e transparência. Uma empresa que transmite credibilidade e confiança!',
  },
  {
    name: 'Sergio Couter',
    service: 'Manutenção de ar-condicionado',
    quote: 'Excelente experiência! A equipe da Infinity AR demonstrou preparo técnico e profissionalismo na manutenção do ar-condicionado. Gostei da atenção, da explicação sobre o serviço e da dedicação em oferecer uma solução adequada. Recomendo!',
  },
  {
    name: 'Priscila Rochely',
    service: 'Refrigeração comercial',
    quote: 'A Infinity AR é uma empresa que passa segurança e confiança. Atendimento atencioso, profissionais responsáveis e preocupação em entregar um serviço bem feito. Para quem precisa de soluções em refrigeração e climatização, vale a pena conhecer!',
  },
];

export const PortfolioTestimonials: React.FC<PortfolioTestimonialsProps> = ({
  onScheduleSimilar,
}) => {
  const [activeVideoIndex, setActiveVideoIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [videoFailed, setVideoFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playAfterChangeRef = useRef(false);
  const hasStartedCarouselRef = useRef(false);
  const activeVideo = VIDEOS[activeVideoIndex];

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let isVisible = false;
    let resumeWhenVisible = playAfterChangeRef.current || !hasStartedCarouselRef.current;
    playAfterChangeRef.current = false;

    const pauseForVisibility = () => {
      if (!video.paused) {
        resumeWhenVisible = true;
        video.pause();
      }
    };

    const resumeIfVisible = () => {
      if (resumeWhenVisible && isVisible && document.visibilityState === 'visible') {
        resumeWhenVisible = false;
        hasStartedCarouselRef.current = true;
        void video.play().catch(() => {});
      }
    };

    const observer = new IntersectionObserver(([entry]) => {
      isVisible = Boolean(entry && entry.intersectionRatio >= 0.15);
      if (isVisible) resumeIfVisible();
      else pauseForVisibility();
    }, { threshold: [0, 0.15] });
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') pauseForVisibility();
      else resumeIfVisible();
    };

    observer.observe(video);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      video.pause();
    };
  }, [activeVideoIndex]);

  const changeVideo = (direction: number, playNext = false) => {
    const video = videoRef.current;
    playAfterChangeRef.current = playNext || Boolean(video && !video.paused);
    video?.pause();
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setVideoFailed(false);
    setActiveVideoIndex((current) => (current + direction + VIDEOS.length) % VIDEOS.length);
  };

  const togglePlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    if (videoRef.current) videoRef.current.muted = nextMuted;
    setIsMuted(nextMuted);
  };

  return (
    <>
      <section id="portfolio" className="border-b border-slate-200 bg-[#f2f7f6] py-16 lg:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.5 }}
            className="mb-9 flex flex-col justify-between gap-5 md:flex-row md:items-end"
          >
            <div className="max-w-2xl">
              <p className="mb-2 text-xs font-bold uppercase text-[#07849a]">Infinity AR em ação</p>
              <h2 className="font-display text-2xl font-bold text-[#132c3e] sm:text-3xl lg:text-4xl">
                Cuidado que você pode ver
              </h2>
              <p className="mt-3 max-w-xl text-base leading-relaxed text-slate-600">
                Registros da nossa equipe cuidando de equipamentos de climatização.
              </p>
            </div>
            <p className="inline-flex items-center gap-2 text-sm font-medium text-slate-600">
              <MapPin className="h-4 w-4 text-[#07849a]" />
              Uberlândia e região
            </p>
          </motion.div>

          <div
            role="region"
            aria-roledescription="carrossel"
            aria-label="Vídeos da Infinity AR"
            className="grid overflow-hidden rounded-lg border border-[#d1e4e0] bg-white md:grid-cols-2"
          >
            <div className="flex flex-col bg-[#12364c]">
              <div className="relative flex justify-center px-4 pt-4 sm:px-8 sm:pt-6">
                <video
                  key={activeVideo.src}
                  ref={videoRef}
                  src={activeVideo.src}
                  muted={isMuted}
                  playsInline
                  preload="metadata"
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={() => {
                    setIsPlaying(false);
                    if (activeVideoIndex < VIDEOS.length - 1) changeVideo(1, true);
                  }}
                  onLoadedMetadata={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
                  onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
                  onClick={togglePlayback}
                  onError={() => setVideoFailed(true)}
                  aria-label={activeVideo.title}
                  className="aspect-[9/16] w-full max-w-[280px] cursor-pointer bg-[#0b2736] object-contain"
                />
                {!isPlaying && !videoFailed && (
                  <button
                    type="button"
                    onClick={togglePlayback}
                    aria-label="Reproduzir vídeo"
                    title="Reproduzir vídeo"
                    className="absolute inset-0 m-auto flex h-14 w-14 items-center justify-center rounded-lg border border-sky-400/50 bg-[#0B3B75]/90 text-white shadow-lg transition-colors hover:bg-[#0284C7]"
                  >
                    <Play className="ml-0.5 h-6 w-6" />
                  </button>
                )}
                {videoFailed && (
                  <p role="alert" className="absolute inset-0 flex items-center justify-center bg-[#0b2736] px-6 text-center text-sm text-white">
                    Não foi possível carregar o vídeo.
                  </p>
                )}
              </div>
              <div className="flex min-h-14 items-center gap-2 border-t border-slate-800 bg-[#081222] px-3 py-2.5 sm:gap-3 sm:px-4">
                <button
                  type="button"
                  onClick={togglePlayback}
                  disabled={videoFailed}
                  aria-label={isPlaying ? 'Pausar vídeo' : 'Reproduzir vídeo'}
                  title={isPlaying ? 'Pausar vídeo' : 'Reproduzir vídeo'}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-slate-800/80 text-white transition-colors hover:bg-[#0B3B75] disabled:opacity-50"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={duration || 0}
                  step="0.1"
                  value={Math.min(currentTime, duration || 0)}
                  disabled={!duration || videoFailed}
                  onChange={(event) => {
                    const time = Number(event.currentTarget.value);
                    if (videoRef.current) videoRef.current.currentTime = time;
                    setCurrentTime(time);
                  }}
                  aria-label="Progresso do vídeo"
                  className="min-w-0 flex-1 cursor-pointer accent-[#95c83d] disabled:cursor-not-allowed"
                />
                <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                  {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
                </span>
                <button
                  type="button"
                  onClick={toggleMute}
                  disabled={videoFailed}
                  aria-label={isMuted ? 'Ativar som do vídeo' : 'Silenciar vídeo'}
                  title={isMuted ? 'Ativar som do vídeo' : 'Silenciar vídeo'}
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/90 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#0B3B75] disabled:opacity-50"
                >
                  {isMuted ? <VolumeX className="h-4 w-4 text-sky-300" /> : <Volume2 className="h-4 w-4 text-sky-300" />}
                  <span className="hidden sm:inline">{isMuted ? 'Ativar som' : 'Som ativo'}</span>
                </button>
              </div>
            </div>
            <div className="flex flex-col justify-between gap-8 p-5 sm:p-8">
              <div aria-live="polite" aria-atomic="true">
                <p className="mb-2 text-xs font-bold uppercase text-[#07849a]">{activeVideo.label}</p>
                <h3 className="font-display text-xl font-bold text-[#132c3e] sm:text-2xl">{activeVideo.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">{activeVideo.description}</p>
              </div>
              <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-5">
                <span className="text-sm font-semibold tabular-nums text-slate-600">
                  Vídeo {activeVideoIndex + 1} de {VIDEOS.length}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => changeVideo(-1)}
                    aria-label="Vídeo anterior"
                    title="Vídeo anterior"
                    className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-slate-300 text-[#0b3b75] transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => changeVideo(1)}
                    aria-label="Próximo vídeo"
                    title="Próximo vídeo"
                    className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-slate-300 text-[#0b3b75] transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onScheduleSimilar('Limpeza', 'Ar-condicionado')}
              className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[#0b3b75] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#092e5c]"
            >
              Agendar limpeza <ArrowRight className="h-4 w-4" />
            </button>
            <a
              href={BUSINESS_INFO.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-[#a9c5d0] bg-white px-5 py-3 text-sm font-semibold text-[#0b3b75] transition-colors hover:border-[#0b3b75] hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              <Instagram className="h-4 w-4" /> {BUSINESS_INFO.instagramHandle}
            </a>
          </div>
        </div>
      </section>

      <section id="depoimentos" className="border-b border-slate-200 bg-white py-16 lg:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="mb-2 text-xs font-bold uppercase text-[#07849a]">Nossa comunidade</p>
              <h2 className="font-display text-2xl font-bold text-[#132c3e] sm:text-3xl">
                Comentários no Instagram
              </h2>
            </div>
            <a href={BUSINESS_INFO.instagramUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-semibold text-[#0b3b75] hover:underline">
              <Instagram className="h-4 w-4" /> Ver perfil
            </a>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {COMMENTS.map((comment) => (
              <blockquote key={comment.handle} className="rounded-lg border border-slate-200 bg-slate-50 p-6">
                <Quote className="mb-4 h-6 w-6 text-[#07849a]" />
                <p className="font-display text-lg font-semibold text-[#132c3e]">“{comment.quote}”</p>
                <footer className="mt-4 text-sm text-slate-500">{comment.handle}</footer>
              </blockquote>
            ))}
          </div>
          <h3 className="mt-10 mb-4 font-display text-lg font-bold text-[#132c3e]">
            Depoimentos de clientes
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {TESTIMONIALS.map((testimonial) => (
              <blockquote key={testimonial.name} className="rounded-lg border border-slate-200 bg-slate-50 p-6">
                <Quote className="mb-4 h-6 w-6 text-[#07849a]" />
                <p className="font-display text-lg font-semibold text-[#132c3e]">“{testimonial.quote}”</p>
                <footer className="mt-4 text-sm text-slate-500">
                  <span className="font-semibold text-[#132c3e]">{testimonial.name}</span>
                  <span className="block">{testimonial.service}</span>
                </footer>
              </blockquote>
            ))}
          </div>
        </div>
      </section>
    </>
  );
};