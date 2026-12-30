# Infinity AR Refrigeração e Climatização

Site de atendimento da Infinity AR Refrigeração e Climatização, com solicitações de contato técnico registradas no Google Calendar. Pedidos normais ficam pendentes de avaliação pela equipe; pedidos prioritários seguem um fluxo de retenção temporária descrito neste README.

O Google Calendar é a fonte de verdade da agenda: disponibilidade, solicitações, dados do atendimento e status ficam registrados nos eventos. O sistema não grava agendamentos em arquivos locais. Solicitações prioritárias passam por análise do técnico e retenções temporárias; o painel não processa nem detecta pagamentos.

> **Contexto comercial:** este projeto será vendido e entregue a um cliente. Ao preparar novas instalações ou alterações, considerar a configuração específica do cliente, a transferência segura de credenciais e acessos, a revisão do aviso de privacidade e os requisitos de segurança e operação para produção. Não reutilizar os dados, contas ou segredos desta instalação sem autorização do cliente.

> **Licença:** o código deste projeto está sob a licença MIT. Consulte o arquivo [LICENSE](./LICENSE) para os termos completos. A licença permite uso e distribuição comercial; a venda ao cliente, por si só, não concede exclusividade sobre o código.

## Requisitos

- Node.js 24.12 ou superior
- Uma agenda Google compartilhada com uma service account com permissão para criar e editar eventos
- Firebase Authentication configurado para login Google das contas administrativas

## Configuração local

1. Instale as dependências com `npm install`.
2. Copie `.env.example` para `.env` e preencha as credenciais do Google Calendar, e-mails administrativos e os dados públicos do controlador usados no Aviso de Privacidade.
3. Configure `firebase-applet-config.json` e autorize os domínios de desenvolvimento e produção no Firebase Authentication.
4. Inicie o servidor com `npm run dev` e abra `http://localhost:3000`.

### Variáveis principais

Variáveis `VITE_` são públicas e entram no bundle do site. As demais são somente do servidor:

| Variável | Finalidade |
| --- | --- |
| `BUSINESS_TIMEZONE` | Fuso horário oficial da operação. Use `America/Sao_Paulo`; o fuso do navegador do cliente não altera a agenda. |
| `SERVICE_DURATION_MINUTES` | Duração padrão do serviço, em minutos. |
| `TRAVEL_BUFFER_MINUTES` | Margem de deslocamento entre atendimentos. |
| `GOOGLE_CALENDAR_ID` | Agenda usada como fonte de verdade. |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | E-mail da service account com acesso à agenda. |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | Chave privada da service account; nunca deve usar prefixo `VITE_`. |
| `TECHNICIAN_EMAIL` | E-mail operacional do técnico. |
| `ADMIN_EMAILS` | Contas Google autorizadas no painel administrativo, separadas por vírgula. |
| `VITE_LEGAL_NAME` | Nome empresarial ou responsável legal exibido no aviso de privacidade. |
| `VITE_CNPJ` | CNPJ exibido no aviso de privacidade. |
| `VITE_BUSINESS_NAME` | Nome fantasia exibido no site. |
| `VITE_TECHNICIAN_NAME` | Nome do técnico responsável exibido no site. |
| `VITE_PRIVACY_EMAIL` | E-mail de contato sobre privacidade. |

Sem a service account do Calendar, o servidor pode iniciar, mas não consulta disponibilidade nem aceita solicitações. A chave privada da service account deve permanecer somente no `.env`/Secrets do ambiente de servidor; nunca use uma variável `VITE_` para segredos.

### Regras de agendamento

- O servidor valida datas e horários usando `BUSINESS_TIMEZONE`.
- A disponibilidade é consultada novamente no servidor no momento do envio; a disponibilidade mostrada no navegador não é garantia de reserva.
- O cliente envia uma chave de idempotência. Se houver reenvio ou perda da resposta, a mesma solicitação não cria outro evento.
- O servidor usa um bloqueio distribuído temporário no Google Calendar, transparente e privado, para impedir que múltiplas instâncias processem reservas simultaneamente.
- Se o horário já tiver sido ocupado, a API retorna HTTP `409` e o cliente deve escolher outro horário.
- Dados de empresa, referência, apartamento, bloco, endereço, telefone e observações são gravados na descrição e nas propriedades privadas do evento.

## Painel administrativo

Acesse `/admin` com uma conta Google autorizada em `ADMIN_EMAILS`, adicionada aos usuários de teste OAuth quando aplicável e com permissão para acessar a agenda. O painel é organizado em quatro áreas:

- **Visão geral:** alertas de prioridade e conflito, resumo do dia e próximos atendimentos.
- **Agenda:** ocupação semanal e horários disponíveis consultados no Google Calendar. Em telas pequenas, os dias são apresentados em lista. Esta visão é auxiliar e não substitui a agenda Google.
- **Solicitações:** busca por cliente, telefone ou serviço, filtros por tipo e situação, detalhes do atendimento e ações administrativas.
- **Relatórios:** seleção de período diário, semanal ou mensal, contagens por situação e indicadores de prioridade, conversão e serviços mais solicitados. A exportação CSV inclui todo o período escolhido e não é alterada pelos filtros da lista.

Cada solicitação apresenta uma ação principal adequada à etapa atual; as ações complementares ficam em **Mais ações**. O envio ou reenvio dos detalhes ao técnico, a alteração de status e o cancelamento pedem confirmação no painel. A opção **Abrir no Google Agenda** leva ao evento correspondente.

### Fluxo de orçamento prioritário

1. Um novo pedido prioritário bloqueia temporariamente um horário disponível por até 15 minutos para análise do técnico.
2. Se o técnico registrar que solicitou o sinal, começa uma nova retenção de até 30 minutos. O sistema não envia cobrança, recebe comprovantes nem verifica pagamentos.
3. O técnico só deve registrar a confirmação manual depois de verificar o recebimento. Essa ação transforma a retenção temporária em reserva prioritária; sem confirmação dentro do prazo, o pedido expira e o horário é liberado.
4. O painel registra os valores e os horários das ações para acompanhamento. O valor padrão documentado no fluxo atual é R$ 150,00 no total, com sinal de R$ 75,00; valide as condições comerciais antes de oferecer o serviço.

O botão **Atualizar** recarrega os dados sem encerrar a sessão; **Sair** encerra o acesso administrativo. Ao cancelar uma solicitação pelo painel, os dados pessoais de contato e endereço são removidos do evento, enquanto um registro operacional mínimo pode permanecer por até 90 dias para relatórios, conforme o fluxo implementado. Consulte o [`FIREBASE_APPLET_CONFIG_SETUP.md`](./FIREBASE_APPLET_CONFIG_SETUP.md) para configuração de login e acesso.

O painel permite alternar entre tema claro e escuro pelo botão no cabeçalho; a preferência fica salva localmente neste navegador. A opção é exclusiva da área administrativa. O formulário público de agendamento permanece no tema claro, para manter uma experiência simples e consistente; não há necessidade funcional de oferecer um seletor nele neste momento.

### Instalar o painel como aplicativo (PWA)

O PWA é oferecido somente dentro de `/admin/`; o site público não recebe manifesto nem service worker. Em navegador compatível, use **Instalar app** no painel ou a opção de instalação do menu do navegador. A instalação requer HTTPS (localhost é aceito para desenvolvimento) e pode não ser oferecida por todos os navegadores. O service worker tem escopo restrito ao painel e **não intercepta requisições nem mantém cache/offline**: agenda e solicitações continuam sendo carregadas do servidor, protegidas pela autenticação administrativa existente. Respostas de `/api/admin/*`, que podem conter dados pessoais, recebem `Cache-Control: no-store, private`.

## Produção

Execute `npm run lint`, `npm run build` e inicie o servidor com `npm start`, definindo `NODE_ENV=production`. O serviço precisa executar o backend Node/Express, permitir chamadas HTTPS ao Google Calendar e manter as variáveis privadas nos Secrets da plataforma. Os dados dos pedidos não são gravados em arquivos locais.

Vercel, Netlify ou outra plataforma serverless exigem uma adaptação do entrypoint Express para funções da plataforma. O bloqueio distribuído reduz o risco de concorrência entre instâncias, mas a operação depende da disponibilidade e consistência da API do Google Calendar. Para volume elevado, múltiplos técnicos ou necessidade de garantia transacional mais forte, recomenda-se adicionar um banco com restrição única para reservas e manter o Calendar como agenda operacional.

Antes de publicar, configure o responsável legal, CNPJ, nome fantasia, técnico responsável e contato de privacidade nas variáveis `VITE_LEGAL_NAME`, `VITE_CNPJ`, `VITE_BUSINESS_NAME`, `VITE_TECHNICIAN_NAME` e `VITE_PRIVACY_EMAIL`. O texto do aviso e a base legal devem ser revisados pela empresa com assessoria especializada; este código não certifica conformidade jurídica com a LGPD.

Antes de vender ou publicar uma nova instalação, valide também: permissões da service account na agenda correta, fuso horário, duração e margem de deslocamento, contas administrativas, domínio autorizado no Firebase, HTTPS, limites da plataforma e o endereço do técnico. O painel envia os detalhes ao técnico pela API do Gmail, usando a conta Google conectada e autorizada no painel; não requer SMTP, Resend ou SendGrid. O login solicita o escopo `gmail.send`, portanto confirme que a conta tem permissão para enviar e-mail e que o consentimento OAuth está configurado para o ambiente de produção.
