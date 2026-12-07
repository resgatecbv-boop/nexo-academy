# Versão de teste on-line (Render, plano gratuito)

Ambiente para **testar pelo navegador** antes de contratar a VPS. Dados fictícios (mentoria de
Segurança do Trabalho), pagamentos **simulados** (nada é cobrado) e uma faixa amarela avisando
que é demonstração. Não use para vender de verdade.

## O que você faz (uns 10 minutos, sem cartão de crédito)

1. Crie uma conta gratuita em https://render.com entrando com o **GitHub** (o mesmo dono do repositório).
2. No painel do Render: **New › Blueprint**. Autorize o Render a ler o repositório `nexo-academy` e escolha-o.
3. O Render lê o arquivo `render.yaml` e mostra o banco `nexo-demo-db` e o serviço `nexo-academy-demo`.
   Ele pede três valores:
   - `SEED_OWNER_EMAIL`: o e-mail com que você vai entrar como administrador;
   - `SEED_OWNER_PASSWORD`: uma senha forte (mínimo 10 caracteres) — anote;
   - (os demais já vêm preenchidos).
4. Clique em **Apply**. A primeira publicação leva de 5 a 10 minutos.
5. Abra o endereço que aparece no serviço (algo como `https://nexo-academy-demo.onrender.com`).

## Logins de teste

| Perfil | E-mail | Senha |
| --- | --- | --- |
| Administrador | o e-mail que você informou | a senha que você informou |
| Mentor (Marcos Tavares) | `marcos.tavares@demo.nexo` | `Demo@123456` |
| Aluno | `aluno@demo.nexo` | `Demo@123456` |

Para testar uma compra: entre como aluno, abra **Mentorias**, escolha um pacote, **Comprar** ›
**Ir para o pagamento** › **Simular Pix aprovado** e depois agende a sessão.

## Limites do plano gratuito

- O site "dorme" após 15 minutos sem acesso; o primeiro acesso depois disso demora cerca de 1 minuto.
- O banco gratuito **expira em 30 dias** (o Render avisa por e-mail). Para continuar, é só criar outro Blueprint ou passar para a VPS.
- O disco é temporário: fotos que **você** enviar somem quando o site reinicia. As fotos da demonstração são repostas sozinhas.
- E-mails não são enviados (não há SMTP); convites e recuperação de senha só aparecem no log do serviço.

## Depois do teste

Apague o serviço e o banco no painel do Render. A instalação real é feita na VPS (`deploy/LEIAME.md`),
sem `DEMO_MODE` e com pagamento real.
