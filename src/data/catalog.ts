const configuredBusinessName = import.meta.env.VITE_BUSINESS_NAME?.trim();
const configuredTechnicianName = import.meta.env.VITE_TECHNICIAN_NAME?.trim();

export const BUSINESS_INFO = {
  brandName: 'Infinity AR',
  fullName: configuredBusinessName || 'Infinity AR Refrigeração e Climatização',
  technicianName: configuredTechnicianName || 'técnico responsável',
  whatsappRaw: '5534996555511',
  whatsappDisplay: '(34) 99655-5511',
  region: 'Uberlândia e Triângulo Mineiro · MG',
  instagramHandle: '@infinityar.refri',
  instagramUrl: 'https://www.instagram.com/infinityar.refri/',
};

export const SERVICE_OPTIONS: string[] = [
  'Instalação',
  'Manutenção',
  'Limpeza',
  'Câmaras Frias',
  'Infraestruturas',
  'Geladeiras Industriais',
];

export const CORE_CAPABILITIES = [
  {
    number: '01',
    title: 'Instalação',
    subtitle: 'Equipamentos de refrigeração',
    description:
      'Instalação técnica de equipamentos e sistemas de refrigeração conforme a necessidade do local.',
    specs: 'Instalação de equipamentos de refrigeração',
    serviceKey: 'Instalação',
  },
  {
    number: '02',
    title: 'Manutenção',
    subtitle: 'Equipamentos de refrigeração',
    description:
      'Manutenção de equipamentos e sistemas de refrigeração para apoiar seu funcionamento adequado.',
    specs: 'Manutenção de equipamentos de refrigeração',
    serviceKey: 'Manutenção',
  },
  {
    number: '03',
    title: 'Câmaras Frias',
    subtitle: 'Resfriados e Congelados',
    description:
      'Instalação e manutenção de câmaras frias para conservação de produtos.',
    specs: 'Câmaras frias',
    serviceKey: 'Câmaras Frias',
  },
  {
    number: '04',
    title: 'Infraestruturas',
    subtitle: 'Instalação de equipamentos',
    description:
      'Preparação e execução de infraestrutura necessária para a instalação de equipamentos de refrigeração.',
    specs: 'Infraestrutura para equipamentos de refrigeração',
    serviceKey: 'Infraestruturas',
  },
  {
    number: '05',
    title: 'Geladeiras Industriais',
    subtitle: 'Refrigeração Comercial',
    description:
      'Atendimento de instalação e manutenção de geladeiras industriais.',
    specs: 'Refrigeração industrial',
    serviceKey: 'Geladeiras Industriais',
  },
  {
    number: '06',
    title: 'Limpeza',
    subtitle: 'Ar-condicionado',
    description:
      'Limpeza e higienização de equipamentos de ar-condicionado para residências e empresas.',
    specs: 'Limpeza de ar-condicionado',
    serviceKey: 'Limpeza',
  },
];

