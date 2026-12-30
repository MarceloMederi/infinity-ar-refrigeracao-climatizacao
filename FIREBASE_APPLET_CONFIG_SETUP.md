# Configuração do Firebase e login administrativo

Este guia registra a configuração do app Web Firebase usado pelo painel `/admin`, o login Google e a autorização para consultar a agenda. Ele complementa [`GOOGLE_CALENDAR_SETUP.md`](./GOOGLE_CALENDAR_SETUP.md), que cobre a conta de serviço do servidor.

> A configuração Firebase do app Web não é uma chave privada. Ela é incluída no bundle do navegador. Mesmo assim, não publique credenciais de conta de serviço, chaves privadas, tokens ou valores secretos do `.env`.

## Como esta integração está organizada

Firebase, Google Calendar e a conta de serviço do servidor são componentes separados. O nome visível do projeto pode ser **Infinity**, mas cada projeto Google recebe um ID técnico próprio.

Estado confirmado em 28/12/2026:

- O arquivo `firebase-applet-config.json` já aponta para o novo projeto Firebase Infinity (`projectId: infinity-ab97b`); esse valor e a presença dos campos essenciais foram conferidos sem expor as chaves.
- O novo projeto Firebase **Infinity** foi criado usando `marcelomederi11@gmail.com` como conta temporária de teste. O ID confirmado na URL do console é `infinity-ab97b`.
- O projeto está no plano Spark, o app Web foi registrado e a configuração do SDK já foi copiada para o arquivo local.
- O provedor Google já aparece como **ativado** em Firebase Authentication. Os domínios autorizados de desenvolvimento foram conferidos: `localhost`, `infinity-ab97b.firebaseapp.com` e `infinity-ab97b.web.app`.
- No Google Cloud, o projeto selecionado foi confirmado como `infinity-ab97b` (diferente dos projetos `infinity-519116` e `smart-exchange-515618-s8`). A audiência OAuth está como **Externo** e a lista mostra dois usuários de teste. O status de publicação no topo ainda precisa ser confirmado como **Teste**.
- O domínio de produção será adicionado quando o domínio de hospedagem Infinity estiver confirmado.
- A autorização OAuth e o backend ainda não foram migrados; a conta de teste continua sendo usada durante esta configuração.
- A integração existente com Google Calendar e a conta de serviço do backend ficam preservadas nesta etapa. Não altere suas credenciais ou compartilhamentos durante a criação do Firebase.

O ID técnico do projeto foi confirmado como `infinity-ab97b`. Não o confunda com outros projetos chamados Infinity; o ID técnico não muda quando o nome de exibição é alterado.

## 1. Criar ou selecionar o projeto Firebase

1. Abra o [Firebase Console](https://console.firebase.google.com/) usando a conta temporária definida para os testes.
2. Na tela **Criar um projeto**, use **Infinity** como nome. Projeto criado para este ambiente: ID `infinity-ab97b`.
3. Na etapa de recursos opcionais, deixe **Gemini no Firebase** e **Google Analytics** desativados. Eles não são necessários para Firebase Authentication ou login do painel e podem ser ativados depois, se houver essa necessidade.
4. O Firebase também é um projeto Google Cloud. O projeto criado pode ser aberto no [Google Cloud Console](https://console.cloud.google.com/).

## 2. Registrar o app Web e configurar `firebase-applet-config.json`

1. No Firebase, abra **Configurações do projeto → Geral → Seus aplicativos**.
2. Clique em **Adicionar app**, escolha **Web** (`</>`), informe um apelido como `Infinity AR Site` e registre. App Web registrado no projeto `infinity-ab97b`.
3. Não é necessário habilitar Firebase Hosting; o site pode continuar hospedado no Railway.
4. Na configuração do SDK Web, **Usar o npm** é a opção correta para este projeto. O pacote `firebase` já está nas dependências; não é necessário executar `npm install firebase` novamente.
5. Copie os campos `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId` e `appId` para `firebase-applet-config.json` na raiz do repositório. **Concluído:** a configuração do app Infinity foi copiada. Como o Google Analytics ficou desativado, não copie um `measurementId` antigo; use esse campo apenas se a nova configuração realmente o fornecer.
6. Confirme que `projectId` é `infinity-ab97b`. Não misture valores de apps ou projetos diferentes. O arquivo é importado por `src/lib/firebaseWorkspace.ts` e usado pelo SDK Firebase no navegador.
7. O código do projeto não lê `oAuthClientId` do JSON. A autorização Google será configurada pelo provedor Google do Firebase Authentication, em etapa posterior.
8. Salve o arquivo, reinicie o servidor local e, para produção, gere um novo deploy para que a configuração estática seja incluída no bundle.

Não substitua esse arquivo por um JSON de conta de serviço. O Firebase Web config não contém `private_key`; a chave privada pertence somente ao servidor e deve ficar em variável de ambiente protegida.

## 3. Habilitar login Google no Firebase Authentication

1. No Firebase Console, abra **Authentication** (se necessário, clique em **Começar**).
2. Em **Método de login / Sign-in method**, selecione **Google**, ative e salve. **Concluído:** o provedor aparece como ativado no projeto Infinity.
3. No formulário do provedor, use **Infinity AR Refrigeração e Climatização** como nome público e a conta temporária como e-mail de suporte; confirme os valores salvos no console.
4. Em **Authentication → Configurações → Domínios autorizados**, mantenha `localhost` para desenvolvimento. **Conferido:** a lista também contém `infinity-ab97b.firebaseapp.com` e `infinity-ab97b.web.app`. Adicione o domínio de produção realmente usado pelo site somente quando ele estiver confirmado, sem protocolo ou caminho.

Domínios autorizados apenas permitem que o login seja iniciado por esses hosts; isso não concede acesso à agenda nem autorização de administrador.

## 4. Configurar o público e usuários de teste OAuth

O painel solicita os escopos Google `calendar.events` e `gmail.send` para as ações administrativas. Como são acessos a dados do usuário, o Google pode exibir o aviso **“O Google não verificou este app”** até a verificação OAuth.

1. No Google Cloud Console, selecione o projeto vinculado ao Firebase Infinity e confira o ID `infinity-ab97b` na URL. Não use `infinity-519116` nem o projeto da conta de serviço por engano.
2. Abra **Google Auth Platform → Público-alvo / Audience**. **Concluído:** o tipo de usuário aparece como **Externo**.
3. Mantenha o status de publicação em **Teste / Testing** durante a configuração. A lista atual mostra dois usuários de teste; confirme no topo da página que o status está em **Teste**. Se aparecer **Em produção**, clique em **Voltar para o teste**.
4. Para adicionar ou remover testadores, use a seção **Usuários de teste / Test users**. Cadastre apenas contas que participarão do teste.
5. Em **Acesso a dados / Data access**, confira se os escopos solicitados pelo código são os esperados. Não adicione escopos desnecessários.

O modo de teste é para desenvolvimento e limita o acesso aos testadores cadastrados. A autorização de apps externos em teste que usam escopos além dos básicos pode expirar após sete dias, exigindo novo consentimento. Para disponibilizar o login amplamente em produção e remover os avisos de app não verificado, planeje a verificação OAuth do Google para a marca e os escopos usados.

## 5. Habilitar Google Calendar API nos projetos necessários

APIs são habilitadas por projeto. Para esta arquitetura:

1. No projeto Google Cloud vinculado ao novo Firebase **Infinity**, abra **APIs e serviços → Biblioteca** e ative a **Google Calendar API** para o fluxo OAuth do painel.
2. A API também precisa estar ativada no projeto que contém a conta de serviço do backend. Essa integração é independente do Firebase e será mantida sem alterações nesta etapa.
3. Aguarde a propagação e entre novamente no painel.

Ativar a API em um projeto não a ativa automaticamente nos outros.

## 6. Autorizar o e-mail do administrador

O login Google e a permissão administrativa da aplicação são verificações distintas:

- Em desenvolvimento, configure `ADMIN_EMAILS` no `.env` local.
- No Railway, configure `ADMIN_EMAILS` em **Variables** no serviço da aplicação.
- Informe os e-mails permitidos separados por vírgula, por exemplo:

```dotenv
ADMIN_EMAILS="tecnico@exemplo.com,administrador@exemplo.com"
```

O código remove espaços e compara sem diferenciar maiúsculas/minúsculas. Sem `ADMIN_EMAILS`, o servidor usa `TECHNICIAN_EMAIL` como fallback. Alterações no `.env` local exigem reiniciar o servidor; alterações no Railway exigem salvar as Variables e aguardar o reinício/redeploy do serviço.

Estar em `ADMIN_EMAILS` autoriza o acesso ao painel, mas não transforma o e-mail em usuário de teste OAuth e não compartilha uma agenda com ele.

## 7. Compartilhar a agenda com as identidades que a utilizam

Há duas autorizações independentes:

1. **Conta de serviço do backend:** compartilhe a agenda configurada em `GOOGLE_CALENDAR_ID` com o e-mail definido em `GOOGLE_SERVICE_ACCOUNT_EMAIL`. Para o backend criar e editar solicitações, conceda **Fazer alterações nos eventos**. O compartilhamento atual será preservado; não migre a conta de serviço nesta etapa.
2. **Conta Google que entra no `/admin`:** essa conta precisa ter acesso à agenda indicada por `GOOGLE_CALENDAR_ID`. Se ela não for a proprietária, compartilhe a agenda também com esse e-mail e conceda **Fazer alterações e ver todos os detalhes dos eventos** para que o painel possa listar e alterar eventos privados.

Compartilhar a agenda apenas com a conta de serviço não concede automaticamente acesso à pessoa que faz login no painel. Confirme que `GOOGLE_CALENDAR_ID` contém o ID da agenda correta, não o ID do projeto nem o e-mail da conta de serviço.

Para detalhes sobre a conta de serviço, chave privada, ID da agenda e `.env`, siga [`GOOGLE_CALENDAR_SETUP.md`](./GOOGLE_CALENDAR_SETUP.md). Nunca coloque a chave privada da conta de serviço no `firebase-applet-config.json`, no frontend ou no Git.

## 8. Validar localmente e em produção

Antes de validar o login, conclua a configuração de público/testadores OAuth. Os domínios de desenvolvimento já foram conferidos. O provedor Google está ativo e o objeto Firebase Web aponta para `infinity-ab97b`; o acesso Google ao Calendar/Gmail e as configurações de backend permanecem etapas separadas.

1. Inicie localmente com `npm run dev` e abra `http://localhost:3000/admin`.
2. Entre com uma conta Google que esteja autorizada em `ADMIN_EMAILS`, cadastrada como testadora OAuth (se o app estiver em teste) e autorizada a acessar a agenda.
3. O painel deve mostrar o e-mail conectado, a agenda e a lista de solicitações. Uma lista vazia é normal quando não há solicitações no período consultado.
4. Se fizer um teste pelo formulário, lembre-se de que o servidor local grava na agenda real indicada por `GOOGLE_CALENDAR_ID`. Use dados identificados como teste e remova o evento depois.
5. Em produção, confirme o domínio Railway em **Firebase Authentication → Domínios autorizados**, atualize `ADMIN_EMAILS` e as variáveis privadas no Railway, e faça deploy após alterar o arquivo de configuração Web.

## Diagnóstico

- **`auth/api-key-not-valid`:** compare o `apiKey`, `authDomain` e `projectId` em `firebase-applet-config.json` com a configuração do app Web do mesmo projeto Firebase; confira se a chave está ativa e sem restrição incompatível com os domínios usados.
- **“O Google não verificou este app”:** esperado durante testes com escopos sensíveis. Confira se o projeto correto está em modo de teste e se a conta está em **Test users**. Só prossiga se reconhecer o app e aceitar as permissões solicitadas.
- **“Esta conta não tem permissão para acessar o painel”:** confira se o e-mail usado no login está listado em `ADMIN_EMAILS` no ambiente em execução (local ou Railway).
- **“Falha ao consultar solicitações no Google Agenda”:** confira se a Google Calendar API está ativa no projeto OAuth/Firebase e no projeto da conta de serviço; confira o ID da agenda e as permissões tanto do usuário conectado quanto da conta de serviço.
- **Login funciona em localhost, mas não em produção:** confira o domínio Railway em **Firebase Authentication → Domínios autorizados** e faça um novo deploy se o `firebase-applet-config.json` mudou.

Não compartilhe capturas de tela com tokens, chaves privadas ou valores secretos. Para investigar erro, compartilhe a mensagem e o status HTTP sem incluir credenciais.

## Referências oficiais

- [Adicionar Firebase a um projeto JavaScript](https://firebase.google.com/docs/web/setup)
- [Login com Google no Firebase Authentication](https://firebase.google.com/docs/auth/web/google-signin)
- [Domínios autorizados e erros de autenticação](https://firebase.google.com/docs/auth/faq-and-troubleshooting)
- [Apps OAuth não verificados](https://support.google.com/cloud/answer/7454865)
- [Usuários de teste e envio do app para verificação](https://support.google.com/cloud/answer/13461325)
- [Habilitar APIs Google Workspace](https://developers.google.com/workspace/guides/enable-apis)
- [Compartilhar uma agenda Google](https://support.google.com/calendar/answer/37082)
