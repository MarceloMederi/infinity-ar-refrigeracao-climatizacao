import { useState } from 'react';
import { MotionConfig } from 'motion/react';
import { AdminDashboard } from './components/AdminDashboard';
import { FooterSection } from './components/FooterSection';
import { HeaderNav } from './components/HeaderNav';
import { HeroSection } from './components/HeroSection';
import { PortfolioTestimonials } from './components/PortfolioTestimonials';
import { PrivacyPolicyPage } from './components/PrivacyPolicyPage';
import {
  SchedulingWorkspace,
  type SchedulingPrefill,
} from './components/SchedulingWorkspace';
import { ServicesCatalog } from './components/ServicesCatalog';

export default function App() {
  const isAdminRoute =
    typeof window !== 'undefined' &&
    window.location.pathname.replace(/\/+$/, '') === '/admin';
  const isPrivacyRoute =
    typeof window !== 'undefined' &&
    window.location.pathname.replace(/\/+$/, '') === '/privacidade';

  const [prefill, setPrefill] = useState<SchedulingPrefill | null>(null);

  if (isAdminRoute) {
    return <AdminDashboard />;
  }
  if (isPrivacyRoute) {
    return <PrivacyPolicyPage />;
  }

  const scrollToScheduling = (nextPrefill: Omit<SchedulingPrefill, 'nonce'>) => {
    setPrefill({ ...nextPrefill, nonce: Date.now() });
    const el = document.getElementById('agendamento');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <HeaderNav
          onNavigateSchedule={() =>
            scrollToScheduling({
            })
          }
        />

        <main className="flex-1 overflow-x-clip">
          <HeroSection
            onScheduleClick={() =>
              scrollToScheduling({
              })
            }
            onSelectService={(serviceName) =>
              scrollToScheduling({
                service: serviceName,
              })
            }
          />

          <ServicesCatalog
            onSelectService={(serviceName) =>
              scrollToScheduling({
                service: serviceName,
              })
            }
          />

          <PortfolioTestimonials
            onScheduleSimilar={(serviceHint, modelHint) =>
              scrollToScheduling({
                service: serviceHint,
                equipmentModel: modelHint,
              })
            }
          />

          <SchedulingWorkspace prefill={prefill} />
        </main>

        <FooterSection />
      </div>
    </MotionConfig>
  );
}
