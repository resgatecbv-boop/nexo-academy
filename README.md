# Nexo Academy — Etapa 1 (Fundação)

Plataforma de cursos, mentorias e treinamentos corporativos. Esta entrega cobre a **Etapa 1** do plano:
autenticação, banco de dados, usuários, empresas (multi-tenant), cargos e permissões no backend,
painel administrativo, auditoria e identidade visual personalizável.

> **Não está pronta para produção.** Isso só acontece após a Etapa 10, com validação dos serviços reais
> (SMTP, armazenamento, pagamentos, IA), revisão jurídica (LGPD, termos) e testes dos fluxos críticos.

## Requisitos

- Node.js 20.9 ou superior (testado com 22)
- PostgreSQL 14 ou superior (testado com 16)

## Como rodar

```bash
cp .env.example .env          # preencha DATABASE_URL, APP_ENCRYPTION_KEY e o Proprietário inicial
npm install
npx prisma migrate deploy     # cria as tabelas
npm run db:seed               # 16 cargos padrão + empresa Resgate e Combate + Proprietário
npm run dev                   # http://localhost:3000
```

Gere a chave de criptografia com:
`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`

Sem `SMTP_HOST`, os e-mails (confirmação, convite, recuperação de senha) são **impressos no terminal**
do servidor, com o link. Configure um SMTP real para enviá-los.

## Testes

```bash
createdb nexo_test            # banco separado; o nome precisa terminar em _test
npm test                      # 31 testes de integração contra PostgreSQL real
```

Cobrem: cadastro, confirmação de e-mail, login, senha errada, limite de tentativas, conta suspensa,
recuperação de senha (uso único, expiração, encerramento de sessões), MFA com códigos de recuperação,
isolamento entre empresas, permissões por cargo, prevenção de escalada de privilégios, proteção do último
Proprietário, criação de empresas, auditoria e utilitários (CPF/CNPJ, cores, upload, criptografia).

## O que existe

| Área | Rotas |
| --- | --- |
| Site público | `/`, `/entrar`, `/cadastro`, `/recuperar-senha`, `/redefinir-senha/[token]`, `/definir-senha/[token]`, `/confirmar-email/[token]`, `/verificar-mfa`, `/termos`, `/privacidade` |
| Painel | `/painel` (dashboard), `/painel/usuarios`, `/painel/cargos`, `/painel/empresas` (plataforma), `/painel/empresa` (configurações), `/painel/identidade-visual`, `/painel/auditoria` |
| Conta | `/conta` (perfil, senha, MFA, sessões, exportação de dados LGPD) |
| API | `/api/marca/[companyId]/logo`, `/api/conta/exportar` |

## Arquitetura

```
prisma/schema.prisma      modelo relacional (Company, Branding, User, Role, Membership, Session, ...)
src/lib/rbac/             catálogo de permissões, 16 cargos padrão e função can() de autorização
src/lib/auth/             senhas (bcrypt), sessões no banco, tokens de uso único, MFA (TOTP)
src/server/               regras de negócio: cada função recebe o contexto do usuário e checa permissão,
                          empresa e posse antes de agir; toda alteração grava auditoria na mesma transação
src/app/actions/          Server Actions finas que chamam src/server
src/app/(publico)/        site e telas de autenticação, com a identidade da empresa do domínio
src/app/(app)/            painel com menu lateral (computador) e menu inferior (celular)
tests/                    testes de integração (Vitest)
```

Regras de segurança aplicadas no servidor:

- Toda permissão é checada no backend; a interface só esconde botões.
- Usuários comuns só agem na empresa ativa da sessão e só se tiverem vínculo ativo nela.
- Ninguém concede permissão que não possui, altera o próprio cargo ou remove o último Proprietário.
- Cargos padrão só são editados pela plataforma; o de Proprietário é imutável.
- Senhas com bcrypt (custo 12); tokens guardados apenas como hash SHA-256; segredo do MFA cifrado com AES-256-GCM.
- Limite de tentativas em login, cadastro, recuperação de senha e MFA.
- Logotipos: só PNG, JPEG ou WebP até 1 MB, tipo verificado pelo conteúdo (SVG recusado).
- Cabeçalhos de segurança (HSTS, X-Frame-Options, nosniff, Referrer-Policy).
- Coleta mínima de dados: só nome, e-mail e senha no cadastro; consentimentos registrados com versão e IP.

## Inteligência artificial (Etapa 5)

- Provedor: Claude (Anthropic), chamado somente no servidor. Configure `AI_PROVIDER=anthropic`,
  `ANTHROPIC_API_KEY` e, se quiser, `AI_MODEL` (padrão `claude-opus-5-5`). Sem configuração, os recursos de IA
  ficam indisponíveis. `AI_PROVIDER=teste` serve só para desenvolvimento: não chama IA nenhuma e é bloqueado em produção.
- Base de conhecimento: textos das aulas, informações do curso e texto extraído de PDFs e slides, indexados com
  busca textual do PostgreSQL em português (radicais e pesos). O worker reindexa cursos alterados a cada 5 minutos.
  Busca por embeddings (semântica) depende de um provedor de embeddings e não está ativa nesta etapa.
- Tutor do aluno (`/aprender/[curso]/tutor`): usa só as aulas liberadas para o aluno, cita as fontes e fica
  indisponível durante uma prova em andamento.
- Criação com IA: proposta de curso (`/painel/ia/criar-curso`) e questões a partir do material
  (aba Avaliações). Nada é publicado sem revisão: o curso nasce em rascunho e as questões só entram no banco aprovadas.
- Assistente administrativo (`/painel/ia`): consultas somente leitura, limitadas às permissões do cargo.
- Equipe de agentes (`/painel/ia/equipe`): o agente espião pesquisa na internet, só em páginas públicas, o que mais vende no
  mercado de cursos e cita as fontes; os especialistas em Facebook, Instagram e TikTok escrevem publicações, roteiros e
  calendários usando os cursos da escola e o último relatório do espião feito pela mesma pessoa. Nada é postado sozinho.
  Cada busca na internet é cobrada pela Anthropic à parte dos tokens e entra no custo estimado. Exige `AI_PROVIDER=anthropic`
  e a busca na web liberada na conta. Cargo: permissão `ai.assistant`. Os agentes ficam em `src/server/ai/team.ts`.
- Governança (`/painel/ia/configuracoes`): liga/desliga por recurso, limite mensal de tokens, limite diário por
  usuário e consumo com custo estimado. Textos do material são tratados como dados, nunca como instruções.

## Observações

- `npm audit` aponta uma vulnerabilidade na dependência `effect`, usada apenas pela CLI do Prisma
  (desenvolvimento). A correção exige migrar para Prisma 7, prevista antes da produção.
- Login com Google e Apple, domínio personalizado ativo e PWA completo pertencem às etapas seguintes.

## Páginas de venda (visual de campanha)

Vitrine de cursos, página do curso, vitrine de mentorias, perfil do mentor e página da turma usam um visual
de venda: fundo escuro, fotos reais, cor de destaque, contador regressivo e botão “Tirar dúvidas” pelo WhatsApp.

- **Identidade visual › Páginas de venda**: cor de destaque, cor de fundo, número e mensagem do WhatsApp
  (`{item}` vira o nome do curso/mentoria) e data de fim do contador geral.
- **Fotos**: capa e banner do curso (editar curso), foto e foto de fundo do mentor (Mentoria › Perfil),
  foto de cada pacote (Mentoria › Pacotes) e da turma (página da turma › Editar grupo). JPEG, PNG ou WebP até 3 MB,
  tipo conferido pelo conteúdo; servidas por `/api/imagens/[tipo]/[id]`.
- **Contador por curso**: campo “Fim da oferta” no curso; vazio usa o contador geral.
- **Destaques do mentor**: até 4 linhas “Título: texto”, exibidas em círculos na página do mentor.
- **Demonstração** (desenvolvimento): `npx tsx --env-file=.env --tsconfig tsconfig.json scripts/demo-vendas/seed.ts`
  cria a mentoria fictícia de Segurança do Trabalho com fotos reais (créditos em `scripts/demo-vendas/fotos/CREDITOS.md`).

## Cursos prontos (importação em rascunho)

Cada curso pronto é uma pasta com `curso.json` (dados), `questoes.json` (banco com gabarito), `capa.jpg`, `apostila.pdf` e `dossie.md`.
**Essas pastas não vão para o GitHub**, porque trazem o gabarito das provas. Copie-as para `conteudo/cursos` no servidor
(a pasta está no `.gitignore`) ou informe outro caminho com `--pasta`.

```bash
npm run cursos:importar -- --conferir                              # só confere os arquivos
npm run cursos:importar -- --responsavel=pessoa@escola.com.br      # cria os rascunhos
```

No Docker de produção, deixe os pacotes no volume `/data` e rode no contêiner do worker:
`docker compose exec worker npm run cursos:importar -- --pasta=/data/cursos --responsavel=pessoa@escola.com.br`.

No Windows Server: `C:\nexo\nexo.ps1 cursos`, com o `nexo-cursos.zip` na Área de Trabalho.

O comando nunca publica, não define preço e pula o curso que já existe, para preservar o que foi editado no painel.
Curso com `bloqueio` no `curso.json` tem impedimento conhecido: entra sem certificado e não deve ser publicado até a solução.
O worker converte a apostila em páginas alguns segundos depois. Antes de publicar, a pessoa responsável técnica precisa
aprovar o conteúdo e a escola precisa definir o preço.

## Capas e banners dos cursos

A capa (3:4, em pé) aparece na vitrine, na página de venda e na área do aluno. O banner (16:9) aparece na prévia
quando o link do curso é compartilhado. Os dois podem ser trocados em cada curso, no painel. Para colocar vários de uma vez, use uma pasta
com `capas/<endereço-do-curso>.jpg` e `banners/<endereço-do-curso>.jpg` (fora do Git, são arquivos grandes):

```bash
npm run capas:aplicar -- --pasta=caminho                 # mostra o que mudaria, sem gravar
npm run capas:aplicar -- --pasta=caminho --confirmar     # coloca as imagens, guardando as anteriores
npm run capas:aplicar -- --desfazer                      # volta às anteriores
```

No Windows Server: `C:\nexo\nexo.ps1 capas`, `capas confirmar` e `capas desfazer`, com o `nexo-capas.zip` na Área de Trabalho.

## Identidade visual da Nexo Academy

```bash
npm run identidade:aplicar                    # mostra o que mudaria, sem gravar
npm run identidade:aplicar -- --confirmar     # aplica cores, logotipo e arte do certificado
npm run identidade:aplicar -- --desfazer      # volta ao visual anterior
```

No Windows Server: `C:\nexo\nexo.ps1 identidade`, `identidade confirmar` e `identidade desfazer` (com backup antes).
Os nomes que assinam o certificado ficam em **Certificados › Modelo** e valem para os próximos emitidos.

## Comunidade

Mural em `/comunidade` (menu do aluno e menu inferior do celular): espaço "Geral" da escola e um espaço por curso,
visível só para matriculados, para a equipe do curso e para a moderação. Publicações, perguntas, comentários e curtidas;
comunicados ficam fixados. Quem tem a permissão `community.moderate` (administrador, diretor educacional e coordenador
pedagógico) fixa, oculta, exclui e liga/desliga a comunidade; o responsável e os instrutores moderam o espaço do curso.
Ocultar, reexibir e excluir publicação de outra pessoa ficam na auditoria. Limite de 15 publicações a cada 10 minutos por pessoa.

## Vídeo protegido (Panda Vídeo)

Aulas aceitam o link do player do Panda Vídeo (`https://player-vz-….tv.pandavideo.com.br/embed/?v=…`), além de YouTube e Vimeo.
Em **Configurações › Vídeo protegido**, informe o ID do grupo de DRM e a chave secreta (Panda: Segurança › Integrar DRM › API).
Cada aluno passa a receber o player com marca d'água "Licenciado para / nome / e-mail", num token JWT HS256 assinado pelo
servidor que vale 6 horas. A chave fica cifrada com `APP_ENCRYPTION_KEY` e nunca vai ao navegador. No Panda, cadastre também
o domínio da plataforma em "domínios permitidos". YouTube e Vimeo continuam sem essa proteção.

## Pixels de anúncios (Facebook e Google)

Em **Configurações › Pixels de anúncios**, informe o ID do Pixel da Meta (só números) e/ou o ID da tag do Google
(`G-…` do Analytics ou `AW-…` do Google Ads). As páginas públicas (vitrine, página de venda, combos, login) mostram um aviso
de cookies e só carregam os pixels depois que o visitante aceita (LGPD). Para o Google Ads, informe também a conversão de
compra (`AW-…/rótulo`). Eventos: `PageView` em cada página e `Purchase` /
`purchase` / `conversion` com valor e ID do pedido quando o pagamento real é confirmado (uma vez por pedido, nunca em
pedidos de teste), enviados só aos IDs da empresa do pedido. A área do aluno não tem pixels.

## Hotmart, Kiwify e Eduzz

Em **Comercial › Hotmart, Kiwify e Eduzz**, cole o token/chave secreta da plataforma, copie a URL de webhook gerada
(`/api/integracoes/<plataforma>/<chave>`) para a plataforma e vincule o ID de cada produto aos cursos que ele libera.
Origem conferida por `X-HOTMART-HOTTOK` (Hotmart), HMAC-SHA1 em `?signature=` (Kiwify) e HMAC-SHA256 em `x-signature` (Eduzz).
Compra aprovada cria a conta (se preciso), matricula e envia o e-mail para criar a senha; reembolso, chargeback ou
cancelamento encerra só as matrículas que aquela venda liberou. Avisos repetidos não duplicam nada, e uma venda
reembolsada não é reaberta por um aviso atrasado. As últimas vendas e falhas (ex.: limite de alunos do plano) aparecem no painel.

## Oferta extra no carrinho (order bump)

Na página do curso (painel), o card **Oferta extra no carrinho** escolhe outro curso à venda e um preço especial menor que
o preço atual dele. Quem tem o curso no carrinho vê a oferta e adiciona com um clique; o pedido cobra o preço especial.
Sem o curso principal (removido do carrinho) a oferta sai junto; se a escola desligar a oferta, o item volta ao preço normal.
O pagamento pelo Mercado Pago aceita Pix, cartão em até 12x e boleto.

## Assinaturas e clube

Em **Comercial › Assinaturas e clube**, crie planos mensais, trimestrais ou anuais com cursos escolhidos ou com o catálogo
inteiro (clube, que inclui os cursos publicados depois). A vitrine fica em `/assinaturas` e o aluno acompanha em
`/assinaturas/minhas`. A cobrança é recorrente pelo Mercado Pago (preapproval sem plano, cartão): cada cobrança aprovada
estende o acesso por mais um período (+3 dias de tolerância); cancelar mantém o acesso até o fim do período pago.
No painel do Mercado Pago, em Webhooks, marque também os eventos **Planos e assinaturas** (`subscription_preapproval` e
`subscription_authorized_payment`) na mesma URL de notificação dos pagamentos.

## Avisos e notificações no celular

O aplicativo (instalável pelo navegador, sem loja) tem um sininho com os avisos de cada pessoa: compra aprovada, curso
liberado, assinatura ativa ou renovada, certificado emitido e comunicados da escola. Em **Educacional › Enviar avisos**,
quem tem a permissão "Enviar avisos aos alunos" manda um comunicado para a escola toda ou para os alunos de um curso.
Quem ativar em **Avisos › Ativar notificações** recebe também no celular ou no computador (Web Push; no iPhone, a partir
do iOS 16.4 e depois de instalar o aplicativo na Tela de Início). O envio para os aparelhos é feito pelo worker. Para
ligar, gere as chaves uma vez com `npm run push:chaves` e coloque `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e
`VAPID_SUBJECT` no `.env.producao`. Sem as chaves, os avisos continuam aparecendo no sininho.

## Automações

Em **Educacional › Automações**, a escola cria e-mails e avisos que saem sozinhos: compra aprovada (boas-vindas),
pedido não pago (recuperar carrinho, Pix ou boleto), matrícula, curso concluído, aluno parado há X dias e assinatura
cancelada, com espera opcional em horas e filtro por curso. Os textos aceitam `{nome}`, `{curso}`, `{link}` e
`{escola}` e já vêm sugeridos. O worker roda as regras a cada 5 minutos; cada pessoa recebe uma vez por acontecimento,
só contam fatos depois de ligar a regra (exceto "aluno parado") e todo e-mail traz o link `/descadastrar` para a pessoa
deixar de receber as mensagens automáticas da escola.

## Versão de teste on-line

Para testar pelo navegador sem VPS: `deploy/DEMO-ONLINE.md` (Render gratuito, `render.yaml` + `Dockerfile.demo`, `DEMO_MODE=true`).

## Regras de publicação, preço, conclusão e nova edição

- **Preço:** vazio é "a definir" (aparece no catálogo, mas não vende nem libera acesso). Gratuito é só quando o preço é 0.
- **Aprovação:** quem monta o curso envia para aprovação; só quem tem a permissão "Aprovar e publicar cursos" publica. O nome, a data e os critérios aprovados ficam na auditoria.
- **Frequência:** curso presencial ou híbrido só conclui e emite certificado com a frequência mínima registrada em Alunos. Se a avaliação prática for exigida, ela também precisa estar registrada como apto.
- **Nova edição:** quem já concluiu pode refazer (matrícula manual, compra, licença, assinatura ou curso gratuito). A edição anterior, com provas e certificado, fica guardada. Em vendas externas, a nova edição só abre se o acesso anterior tiver terminado.
- **Questões:** cada tentativa guarda uma cópia das questões. Editar uma questão só vale para as próximas tentativas.
