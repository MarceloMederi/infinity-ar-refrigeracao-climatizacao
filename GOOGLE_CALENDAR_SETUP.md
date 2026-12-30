# Integração com o Google Calendar

Este guia descreve a configuração local da integração do servidor com uma agenda do Google Calendar usando uma conta de serviço. Use uma agenda secundária de teste até confirmar o funcionamento.

## 1. Criar e configurar o projeto Google Cloud

1. Acesse o [Google Cloud Console](https://console.cloud.google.com/) e selecione ou crie um projeto.
2. Abra **APIs e serviços → Biblioteca**, procure **Google Calendar API** e clique em **Ativar**. Se aparecer **Gerenciar**, ela já está ativa.
3. Em **IAM e administrador → Contas de serviço**, crie uma conta de serviço. Para esta integração, não é necessário atribuir um papel ao projeto.
4. Abra a conta, vá à aba **Chaves → Adicionar chave → Criar nova chave → JSON**. Guarde o arquivo em local privado, fora da pasta do projeto. O JSON contém uma chave privada; nunca o envie por chat, e-mail ou commit.

## 2. Criar e compartilhar uma agenda de teste

1. No [Google Calendar](https://calendar.google.com/), crie uma agenda secundária para testes.
2. Em **Configurações e compartilhamento → Compartilhar com pessoas ou grupos específicos**, adicione o e-mail `client_email` da conta de serviço que esta no arquivo JSON criado com a chave.
3. Conceda a permissão **Fazer alterações nos eventos**.
4. Em **Configurações da agenda → Integrar agenda**, copie o **ID da agenda**. Não use `project_id` ou `client_id` do JSON no lugar desse ID.

## 3. Configurar o `.env`

Na raiz do projeto, crie o arquivo local a partir do exemplo:

```powershell
Copy-Item .env.example .env
```

Edite `.env` e preencha as configurações privadas:

```dotenv
GOOGLE_CALENDAR_ID="<ID da agenda de teste>"
GOOGLE_SERVICE_ACCOUNT_EMAIL="<client_email da conta de serviço>"
GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n<conteúdo da chave>\n-----END PRIVATE KEY-----\n"
```

Para a chave privada, copie apenas o valor `private_key` do JSON e mantenha os `\n` literais em uma única linha entre aspas. Não inclua as aspas do JSON, vírgula ou chaves `{}`. Nunca use um prefixo `VITE_` para essa chave: ela só pode ficar no servidor.

O `.gitignore` ignora `.env*` (exceto `.env.example`) e arquivos `smart-exchange-*.json`. Mesmo assim, mantenha o JSON fora da pasta do projeto e nunca compartilhe capturas ou anexos com a chave visível.

## 4. Iniciar e testar a leitura

Inicie o servidor:

```powershell
npm run dev
```

Acesse `http://localhost:3000/api/available-slots?date=AAAA-MM-DD`, usando uma data futura dentro dos próximos 30 dias. Uma resposta HTTP 200 com `slots` indica que a consulta à agenda funcionou. Por exemplo:

```powershell
curl.exe -i "http://localhost:3000/api/available-slots?date=2026-11-24"
```

Se a porta 3000 já estiver em uso, pare a outra instância ou inicie esta em outra porta no PowerShell:

```powershell
$env:PORT = '3001'
npm run dev
```

Nesse caso, consulte `http://localhost:3001/api/available-slots?date=AAAA-MM-DD`.

## 5. Testar a gravação

1. Envie pelo formulário do site uma solicitação de teste com dados fictícios e um horário disponível.
2. Confirme que o evento apareceu na agenda secundária com o prefixo `[PENDENTE]`.
3. Apague o evento de teste na agenda quando terminar.

A consulta de horários é somente de leitura. O envio do formulário cria um evento real na agenda configurada.

## Diagnóstico

- **403 `PERMISSION_DENIED` indicando que a Calendar API está desativada:** ative a API no projeto Google Cloud associado à conta de serviço e aguarde a propagação.
- **403 `PERMISSION_DENIED` por acesso à agenda:** confirme que a agenda foi compartilhada com o mesmo e-mail definido em `GOOGLE_SERVICE_ACCOUNT_EMAIL`, com permissão para editar eventos.
- **404 ou agenda não encontrada:** confira se `GOOGLE_CALENDAR_ID` é o ID exibido em **Integrar agenda** e corresponde à agenda compartilhada.
- **Erro ao assinar token/chave inválida:** confira se `GOOGLE_SERVICE_ACCOUNT_EMAIL` e `private_key` pertencem ao mesmo JSON ativo e se os `\n` foram mantidos corretamente.
- Consulte o terminal do servidor para o status e motivo retornados pelo Google. Não imprima nem compartilhe tokens ou chaves.

## Rotação de chave

Se uma chave privada for enviada em anexo, commitada ou compartilhada fora do local seguro, considere-a comprometida: exclua-a em **IAM e administrador → Contas de serviço → Chaves**, gere outra e atualize o `.env` local. Remover o arquivo do projeto não invalida a chave antiga.
