import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { BUSINESS_INFO } from '../data/catalog';

const legalName = import.meta.env.VITE_LEGAL_NAME?.trim() || '';
const cnpj = import.meta.env.VITE_CNPJ?.trim() || '';
const privacyEmail = import.meta.env.VITE_PRIVACY_EMAIL?.trim() || '';
const businessName = import.meta.env.VITE_BUSINESS_NAME?.trim() || BUSINESS_INFO.fullName;
const privacyContact = privacyEmail || `WhatsApp ${BUSINESS_INFO.whatsappDisplay}`;

export const PrivacyPolicyPage: React.FC = () => (
  <main className="min-h-screen bg-slate-50 text-slate-900">
    <header className="border-b border-slate-200 bg-white">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5">
        <a href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-[#0B3B75]">
          <ArrowLeft className="w-4 h-4" /> Voltar ao site
        </a>
      </div>
    </header>

    <article className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-7">
      <div>
        <p className="text-xs font-semibold uppercase text-sky-700">{businessName}</p>
        <h1 className="font-display text-3xl font-bold mt-2">Aviso de Privacidade</h1>
        <p className="text-sm text-slate-500 mt-2">Última atualização: 19 de dezembro de 2026</p>
      </div>

      <p className="text-sm leading-6 text-slate-700">
        Este aviso explica como {businessName} trata seus dados pessoais quando você solicita atendimento
        pelo site. O controlador é {legalName || businessName}{cnpj ? `, CNPJ ${cnpj}` : ''}. Para dúvidas
        ou solicitações sobre privacidade, fale pelo canal {privacyContact}.
      </p>

      <section className="space-y-2">
        <h2 className="font-display text-xl font-bold">Quais dados e para quê</h2>
        <p className="text-sm leading-6 text-slate-700">
          Podemos tratar nome, telefone, serviço, tipo de solicitação (normal ou prioritária), data e horário
          preferidos, CEP e endereço, tipo de imóvel, empresa, apartamento/bloco, referência, modelo do
          equipamento, observações e registros de ciência das condições exibidas. Usamos esses dados para
          analisar o pedido, verificar disponibilidade, priorizar o contato quando solicitado, organizar e
          realizar o atendimento e entrar em contato. A base legal é a adoção de procedimentos preliminares relacionados
          a contrato, a pedido do titular; quando aplicável, também podemos tratar dados para cumprir obrigações
          legais ou exercer direitos. A confirmação de leitura no formulário registra sua ciência; não autoriza
          publicidade ou uso incompatível com estas finalidades.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-xl font-bold">Onde os dados são tratados</h2>
        <p className="text-sm leading-6 text-slate-700">
          O pedido é processado pela aplicação hospedada na Railway e registrado no Google Calendar da empresa,
          onde fica acessível às contas autorizadas para organizar o atendimento. O painel administrativo usa
          autenticação do Firebase/Google. Ao consultar o CEP, somente o CEP é enviado ao ViaCEP para buscar o
          endereço. Pedidos prioritários bloqueiam temporariamente um horário disponível por até 15 minutos
          para análise do técnico. Se o técnico solicitar o sinal, inicia-se um novo prazo de até 30 minutos
          para confirmação manual do pagamento. Se o técnico não agir no primeiro prazo ou o sinal não for
          confirmado no segundo, a solicitação é cancelada e o horário liberado. O painel registra o pedido
          do sinal e a confirmação operacional feita manualmente pelo técnico; não recebe, processa nem
          verifica pagamentos e não coleta dados de cartão ou conta. Valor e pagamento são combinados
          diretamente com o técnico. Esses
          fornecedores tratam dados conforme seus serviços e configurações; o controlador deve verificar os
          termos, permissões de acesso e eventuais transferências internacionais aplicáveis. Não informe dados sensíveis ou
          informações desnecessárias no campo de observações.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-xl font-bold">Retenção e segurança</h2>
        <p className="text-sm leading-6 text-slate-700">
          Solicitações prioritárias expiradas são retiradas da disponibilidade ao fim dos prazos de 15 ou 30 minutos,
          conforme a etapa. Quando um pedido é cancelado manualmente, nome, telefone e endereço são removidos
          do registro; permanecem apenas serviço, data, tipo e situação do pedido e, se prioritário, os valores e
          horários operacionais do sinal, por até 90 dias para relatórios; depois, o registro é excluído. As demais solicitações não confirmadas são removidas após o prazo
          configurado pelo controlador (90 dias por padrão). Atendimentos contratados ou realizados podem ser mantidos pelo tempo necessário
          à prestação do serviço, ao cumprimento de obrigações legais e ao exercício regular de direitos.
          Adotamos controles técnicos e administrativos compatíveis com o serviço e limitamos o acesso às
          contas autorizadas; nenhum sistema é isento de riscos. Se ocorrer incidente que possa causar risco
          ou dano relevante, o controlador fará as comunicações exigidas pela legislação.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-xl font-bold">Seus direitos</h2>
        <p className="text-sm leading-6 text-slate-700">
          Pela LGPD, você pode solicitar confirmação e acesso aos dados, correção, anonimização, bloqueio ou
          eliminação quando cabíveis, informação sobre compartilhamentos, portabilidade nos termos da
          regulamentação e revisão de decisões automatizadas, além de exercer os demais direitos legais.
          Também pode apresentar reclamação à ANPD. Faça seu pedido pelo canal de privacidade indicado acima;
          poderemos solicitar informações para confirmar sua identidade e responderemos nos prazos legais.
        </p>
      </section>
    </article>
  </main>
);
