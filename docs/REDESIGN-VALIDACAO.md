# NEXO Academy — validação antes da publicação

Branch: redesign-astron / PR #6. Não executar migrações em produção sem backup e homologação.
## Ambiente descartável
1. Node compatível com package.json e PostgreSQL separado, com nome terminado em _test.
2. npm ci; npx prisma generate; npx prisma validate; npm run typecheck.
3. Definir TEST_DATABASE_URL para banco descartável. npm test (o setup remove e recria o schema public desse banco).
4. npm run build em ambiente de homologação com variáveis próprias, nunca segredos de produção.
5. Aplicar npx prisma migrate deploy apenas no banco de homologação; iniciar aplicação e worker.
## Aceitação manual
- Login/MFA, troca de empresa, temas, logos e navegação desktop/mobile.
- Cursos gratuitos/pagos, progresso, provas, certificados, tutor e bloqueio durante prova.
- Editor de vitrine: salvar e conferir em outra sessão, isolamento entre empresas.
- CRM: criar/editar/mover oportunidades; verificar restrições por empresa e cargo.
- Automação: ativar lembretes; verificar deduplicação, datas e ausência de envios externos.
- API: emitir chave, consultar com escopo correto, testar 401/403/429, paginação, revogação e expiração.
- IA: consultas CRM/automação, histórico isolado, modo teste; homologar provedor real separadamente.
- Checkout sandbox e webhooks existentes, sem pagamentos reais.
## Publicação
Somente após CI verde e aceitação: backup verificado, revisão da PR, migrações, deploy, smoke tests e monitoramento. Em caso de falha, interromper deploy; avaliar rollback da aplicação e compatibilidade do schema. Não remover colunas/tabelas com dados sem plano específico.
