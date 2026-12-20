# Sistema de Gestão Clínica — Psicologia & Desenvolvimento Humano

Sistema web para gestão de consultório de psicologia, com capa de login personalizada pela sua identidade visual, acessos individuais para colaboradores e parceiros e **controle fino de permissões** para proteger informações sigilosas.

## Funcionalidades

| Módulo | O que faz |
|---|---|
| **Capa e login** | Tela de entrada com a sua logo e identidade. Cada pessoa tem e-mail e senha próprios. Bloqueio após tentativas erradas. |
| **Painel** | Agenda do dia, indicadores, aniversariantes e últimos registros, com atalhos rápidos. |
| **Agenda** | Visões de dia, semana e lista; cores por profissional; sessões recorrentes; aviso de conflito de horário; presencial ou online. |
| **Pacientes** | Ficha completa com abas (visão geral, anamnese, atendimentos, relatórios, financeiro), nome social e assiduidade. |
| **Relatórios e evoluções** 🔒 | Evoluções, anamnese, laudos, pareceres, declarações e registros pessoais, com modelos prontos. Opção **privado** (só a autora e a administração veem). Cada documento sai em papel timbrado, com o logotipo e a assinatura, em **PDF, Word (.docx) ou impressão**. |
| **Gravação da sessão** 🔒 | Na evolução, grave o áudio da sessão direto no navegador (com pausa, cronômetro e "marcar momento" no texto). Exige confirmar o consentimento do(a) paciente; o áudio fica criptografado e cada escuta ou download vai para a auditoria. |
| **Relatório do paciente** 🔒 | Reúne todos os registros do paciente no período: **relatório psicológico** no modelo da clínica (finalidade, histórico, hipóteses diagnósticas, observações e considerações clínicas, conclusão e recomendações — em texto corrido, sem listar as datas das sessões) ou **somente evolução clínica** (sessão a sessão, com frequência e faltas). Sai em PDF, Word ou impressão, com papel timbrado e assinatura. |
| **Assistente de IA** 🔒 | Opcional, ativado pela administração com a chave da API da Anthropic (Claude). **Organizar com IA**: transforma anotações soltas ou ditadas da sessão no modelo padrão de evolução (Demanda / Intervenções / Observações / Plano). **Gerar relatório com IA**: analisa evoluções, anamnese e dados do acompanhamento e redige as seis seções do relatório psicológico. Nome, CPF e contatos do(a) paciente são retirados antes do envio; o resultado é sempre um rascunho para revisão. **Ditado** (opcional): a fala vira texto no editor, pelo reconhecimento de voz do navegador. |
| **Documentos** | Menu próprio e aba no cadastro do paciente, com modelos em papel timbrado: **relatório psicológico**, **laudo** (Resolução CFP 06/2019), **declaração de comparecimento** (do paciente ou acompanhante, a partir da agenda), **recibo** (valor por extenso, a partir do lançamento financeiro), **dados para a NFS-e** (descrição pronta para copiar no Emissor Nacional e registro do nº da nota no financeiro), **encaminhamento** e **contrato de prestação de serviços** (com assinatura das duas partes). Os dados do cadastro entram sozinhos; o texto pode ser editado e salvo como modelo próprio. Tudo sai em PDF, Word ou impressão e fica guardado em *Documentos emitidos*. Cada tipo respeita a permissão do perfil (a secretária não vê laudo, encaminhamento nem relatório). |
| **Contrato em PDF para o paciente assinar** | A administração envia o modelo em **PDF preenchível** (ex.: contrato de psicoterapia) e define o combinado (abordagem, frequência, plataforma, chave PIX). Para cada paciente, o sistema preenche os dados do cadastro, **bloqueia o combinado** (valor, chave PIX) e gera um **link pessoal com validade** para enviar por WhatsApp ou e-mail. Pelo link, o paciente baixa, preenche, assina (gov.br, gratuito, ou à mão) e **devolve o PDF pela mesma página**. O sistema confere o arquivo (aceite marcado, campos preenchidos, assinatura digital), avisa a profissional e guarda tudo cifrado, com data, hash e auditoria; também dá para anexar a via assinada recebida por outro meio. O arquivo devolvido só abre para quem tem acesso ao prontuário (traz a Ficha de Segurança). |
| **Financeiro** | Receitas e despesas, baixa de pagamento, recebimentos em atraso e gráfico dos últimos 6 meses. |
| **Equipe e acessos** | Libere o acesso de colaboradores e escolha, função por função, o que cada pessoa pode **ver**, **editar** ou não acessar. Há modelos prontos (Secretaria, Psicóloga parceira, Estagiária, Financeiro). |
| **Auditoria** | Registro de quem abriu cada relatório sigiloso ou ficha clínica, além de logins e alterações. |
| **Identidade e ajustes** | Kit de logotipos, nomes, cor principal e dados para o cabeçalho dos documentos. |

Busca rápida: **Ctrl + K** (ou a tecla **/**) encontra pacientes e qualquer função.

## Menu e módulos

- **Clientes** — cadastrar, listar clientes e **grupos** (terapêuticos, empresas, famílias, oficinas).
- **Agenda** — agenda geral, **sessões por dia** (presença, falta e pagamento em um clique) e **solicitações de agendamento** vindas da página pública.
- **Mensagens**
  - **Confirmações de consulta**: lembrete com link pessoal (`/c/…`). O paciente confirma, pede remarcação (com recado) ou cancela. A agenda é atualizada sozinha e a equipe recebe um aviso no sino.
  - **Aniversariantes**: parabéns por WhatsApp ou e-mail e um **cartão em imagem** com a identidade visual da clínica.
  - **Modelos e envio**: textos editáveis com campos automáticos e envio automático por e-mail (SMTP, ex.: Gmail com senha de app).
  - O WhatsApp abre com a mensagem pronta, em um clique, porque o envio 100% automático exige a API paga do WhatsApp Business.
  - O histórico fica em *Minha clínica › Logs de notificações*.
- **Sublocação de salas** — agenda das salas (Sala 1, Sala 2 e Sala Zen) por dia, semana ou lista, com uma **cor exclusiva para cada profissional parceiro** (cores já usadas ficam bloqueadas); reservas avulsas ou semanais com aviso de conflito (inclusive com atendimentos da clínica); valores por hora, período ou mês **editáveis pelo administrador a qualquer momento**, valor combinado por parceiro e valor manual por reserva; fechamento do mês com lançamento no Financeiro.
- **Prontuário** — **anamneses estruturadas** nos modelos Adulto, Infantil e Pessoa idosa (respostas em um toque para gênero, escolaridade, estado civil, sintomas, sono etc.; dados do cadastro já preenchidos; salvamento automático; impressão/PDF com assinaturas), evoluções e relatórios sigilosos (criptografados).
- **Financeiro** — painel, receitas, despesas, extrato, fluxo de caixa; cobranças geradas e configuração por cliente (por sessão, mensalidade, pacote, isento); controle de emissão de **Receita Saúde** e **nota fiscal**; repasses de convênio, a profissionais (percentual) e alocação de sala; recibos.
- **Relatórios** — dashboards de clientes, sessões, relacionamento e atendimento; pagamento de sessões, recibo anual (IRPF), financeiro por paciente e lista de sessões.
- **Marketing** — meus serviços, página pública e agendamento online em `/agendar`.
- **Minha clínica** — meus dados, aparência e fontes (7 estilos tipográficos), identidade visual, equipe e acessos, exportar/importar registros (CSV) e logs do sistema.

Observação: Receita Saúde e NFS-e não são emitidas pelo sistema (não há integração oficial); o sistema controla quais pagamentos já tiveram o documento emitido e leva ao site oficial.

## Permissões por campo

O servidor aplica as permissões: os dados que uma pessoa não pode ver nem chegam ao navegador dela.

- **Cadastro de pacientes**: nome, situação, modalidade e profissional
- **Contato e endereço**: telefone, e-mail, endereço, responsável e contato de emergência
- **Documentos pessoais**: CPF, RG e data de nascimento
- **Dados clínicos (anamnese)** 🔒: queixa, hipótese diagnóstica, medicações e histórico
- **Relatórios e evoluções** 🔒
- **Agenda**, **Sublocação de salas**, **Financeiro** e **Painel**
- **Abrangência**: somente os pacientes vinculados à pessoa, ou todos os pacientes

## Segurança e sigilo

- Relatórios e dados clínicos são gravados com **criptografia AES-256-GCM**.
- As senhas são guardadas com *scrypt*, nunca em texto puro.
- Sessões ficam em cookie protegido e expiram em 8 horas (ou 7 dias, se a pessoa marcar "manter conectado").
- Toda abertura de relatório ou ficha clínica fica registrada na auditoria.
- Colaboradores criam a própria senha no primeiro acesso.
- Gravações de áudio só podem ser feitas após confirmar o consentimento do(a) paciente; ficam cifradas no banco e seguem as mesmas regras de acesso da evolução a que pertencem.
- O assistente de IA vem **desligado**. Só funciona depois que a administração cadastra a chave da API (guardada cifrada) e o ativa; antes de cada envio, nome, CPF, e-mails, telefones e campos de identificação da anamnese são retirados, e cada uso fica na auditoria. Registros privados só entram na análise do relatório quando a própria autora marca essa opção.
- A assinatura de cada profissional (desenhada ou enviada como imagem) é guardada cifrada e só aparece nos documentos emitidos por ela. Para validade jurídica plena, assine o PDF também com certificado digital (ICP-Brasil ou gov.br).

> ⚠️ A chave de criptografia fica em `data/.secret.key` (ou na variável `CLINIC_KEY`, 64 caracteres hexadecimais). Sem ela, os dados sigilosos **não podem ser lidos** — por isso ela vai junto, cifrada, na cópia protegida descrita abaixo.

## Backup e migração

Em **Minha clínica → Backup e migração** (somente administração; toda ação pede a senha do administrador e fica nos logs):

- **Cópia de segurança completa (`.rybackup`)** — banco de dados inteiro + chave de criptografia, num arquivo cifrado com AES-256 a partir de uma senha escolhida na hora. Restaura o sistema exatamente como estava, neste ou em outro servidor.
- **Exportar para outro sistema (`.zip`)** — tudo em formatos abertos e legíveis: `planilhas/` (CSV para Excel/Google Planilhas), `dados-completos.json` (todas as tabelas), `tabelas/` (uma planilha por tabela), `prontuarios/` (uma pasta por paciente com anamneses, relatórios e resumo clínico em texto) e `marca/` (logotipos). É possível exportar sem os dados clínicos.
- **Cópias automáticas diárias** em `data/backups/`, com prazo de guarda configurável (7 a 365 dias).
- **Restaurar** — envie o `.rybackup` e a senha; o sistema confere a cópia (integridade e chave) e aplica a troca no próximo início, guardando os dados atuais em `data/backups/antes-da-restauracao-…`.

Também pela linha de comando (por exemplo, num agendamento diário para um HD externo):

```bash
BACKUP_PASSWORD='senha-forte' npm run backup -- /caminho/da/pasta
BACKUP_PASSWORD='senha-forte' npm run backup -- --restaurar arquivo.rybackup
```

## Logotipos (kit de marca)

Em **Identidade e ajustes → Kit de logotipos**, envie cada versão da sua marca uma vez. O sistema escolhe automaticamente a mais adequada para cada lugar:

| Versão | Onde é usada |
|---|---|
| Símbolo / monograma | Menu lateral, ícone da aba do navegador |
| Símbolo para fundo claro | Login no celular, documentos |
| Logotipo vertical | Destaque na capa de login |
| Logotipo horizontal | Capa (alternativa ao vertical) |
| Horizontal para fundo claro | Papel timbrado de relatórios, laudos e declarações |
| Selo circular | Alternativa para o menu e materiais institucionais |

Se uma versão faltar, o sistema usa a mais próxima disponível. Também é possível colocar os arquivos direto em `public/img/brand/` com esses nomes: `simbolo.png`, `simbolo_claro.png`, `vertical.png`, `horizontal.png`, `horizontal_claro.png` e `selo.png` (aceita também .svg, .jpg ou .webp).

## Como executar

Requer **Node.js 22.13 ou superior**.

```bash
npm install
npm start
```

Acesse `http://localhost:3000`. No primeiro acesso, o sistema pede que você crie a conta de administração.

### Demonstração com dados fictícios

```bash
DATA_DIR=./data-demo npm run demo
DATA_DIR=./data-demo npm start
```

Usuários de teste (senha `Demo1234`): `admin@demo.local`, `recepcao@demo.local` e `parceira@demo.local`.

### Em produção

- Use **HTTPS**, por exemplo atrás de um proxy Nginx ou Caddy, ou numa plataforma como Railway ou Render.
- Configure `PORT`, `DATA_DIR` e `CLINIC_KEY` por variáveis de ambiente.
- Programe backups automáticos de `DATA_DIR`.

## Estrutura

```
server/          API (Express + SQLite nativo do Node)
  index.js       rotas, autenticação e aplicação das permissões
  permissions.js catálogo de permissões e modelos prontos
  security.js    senhas, criptografia e limite de tentativas
  db.js          esquema do banco
  prontuario.js  gravações de áudio, assinatura e relatório compilado do paciente
  documentos.js  documentos emitidos e modelos de texto por profissional
  contratos.js   modelos em PDF preenchível, link de assinatura do paciente e vias assinadas
  ia.js          assistente de IA (evolução organizada e relatório redigido a partir do prontuário)
  anamnese.js    anamneses estruturadas
  backup.js      cópias de segurança, exportação e restauração
public/          interface (HTML, CSS e JavaScript, sem build)
scripts/         dados de demonstração
```
