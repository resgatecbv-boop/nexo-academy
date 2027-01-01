# Colocar a Nexo no ar num Windows Server (sem Docker)

Funciona no Windows Server 2019, 2022 ou 2025 (VPS com pelo menos 2 vCPU e 8 GB de RAM).
Tudo roda direto no Windows como serviços: o site (Node.js), o worker, o banco (PostgreSQL 16) e o Caddy,
que cuida do HTTPS sozinho (Let's Encrypt). Nenhuma senha precisa passar por chat ou e-mail: o instalador
gera as senhas do banco e as chaves na hora e guarda só no servidor, em `C:\nexo\.env.producao`.

## 1. DNS (registro.br)
No domínio, em "Editar zona", crie:
- **A** com nome em branco → IP do servidor
- **A** com nome `www` → IP do servidor

## 2. Firewall da hospedagem
Se o painel da Hostinger tiver firewall da VPS, libere as portas **80** e **443** (TCP). O instalador já libera no
firewall do Windows.

## 3. Instalar (uma vez só)
Entre no servidor pela Área de Trabalho Remota, abra o **PowerShell como Administrador** e cole:

```powershell
Set-ExecutionPolicy -Scope Process Bypass -Force; [Net.ServicePointManager]::SecurityProtocol='Tls12'; iwr https://raw.githubusercontent.com/resgatecbv-boop/nexo-academy/main/deploy/windows/nexo.ps1 -OutFile $env:TEMP\nexo.ps1 -UseBasicParsing; & $env:TEMP\nexo.ps1 instalar
```

O instalador pergunta o endereço (Enter aceita `academynexo.com.br`), o seu e-mail, o seu nome e a senha do
Proprietário (não aparece enquanto você digita). Leva de 20 a 40 minutos. No fim aparece **Pronto!** e o site abre
em `https://academynexo.com.br` (o certificado sai no primeiro acesso, se o DNS já apontar para o servidor).

O que ele faz: instala Node.js 22, PostgreSQL 16 (aceitando conexões só do próprio servidor), Caddy, LibreOffice,
Poppler e FFmpeg; baixa a versão mais nova do GitHub, compila, cria o banco, gera as chaves das notificações no
celular, registra os serviços `nexo-app`, `nexo-worker` e `nexo-caddy` (sobem sozinhos com o Windows), libera as
portas 80/443, agenda o backup diário às 03:00 e cria o Proprietário.

**Guarde uma cópia de `C:\nexo\.env.producao` fora do servidor** (tem a chave de criptografia; sem ela o MFA não pode ser lido).

## Dia a dia (PowerShell como Administrador)
| Comando | Para quê |
| --- | --- |
| `C:\nexo\nexo.ps1 atualizar` | instala a versão nova do GitHub (o site fica fora menos de 1 minuto) |
| `C:\nexo\nexo.ps1 status` | situação dos serviços |
| `C:\nexo\nexo.ps1 logs app` (ou `worker`, `caddy`) | últimas linhas do registro |
| `C:\nexo\nexo.ps1 reiniciar` | reinicia tudo |
| `C:\nexo\nexo.ps1 verificar` | confere a configuração de produção |
| `C:\nexo\nexo.ps1 cursos` | importa o `nexo-cursos.zip` (procura em `C:\nexo`, na Área de Trabalho e em Downloads) como rascunho, com backup antes |
| `C:\nexo\nexo.ps1 identidade` | mostra o que a identidade visual da Nexo Academy mudaria; com `confirmar`, aplica (faz backup antes); com `desfazer`, volta ao visual anterior |
| `C:\nexo\nexo.ps1 capas` | mostra quais cursos receberiam capa e banner do `nexo-capas.zip` (procura nos mesmos lugares); com `confirmar`, coloca (faz backup antes); com `desfazer`, volta às imagens anteriores |
| `C:\nexo\nexo.ps1 backup` / `backups` | backup agora / lista os backups |
| `C:\nexo\nexo.ps1 restaurar nexo-AAAAMMDD-HHMMSS.tar.gz` | volta banco e arquivos para um backup |

Para ligar e-mail (Brevo), Mercado Pago ou IA, edite `C:\nexo\.env.producao` no Bloco de Notas
(como Administrador) e rode `C:\nexo\nexo.ps1 reiniciar`.

## Pastas
- `C:\nexo\app` → versão em uso (as 3 últimas ficam em `C:\nexo\versoes` para voltar atrás)
- `C:\nexo\dados\storage` → arquivos dos cursos · `C:\nexo\dados\backups` → backups · `C:\nexo\dados\caddy` → certificados
- `C:\nexo\logs` → registros dos serviços
