# Colocar a plataforma no ar (VPS com Docker)

> Servidor Windows? Veja [windows/LEIAME-WINDOWS.md](windows/LEIAME-WINDOWS.md).

Servidor recomendado: VPS Ubuntu 24.04 com 2 vCPU e 8 GB de RAM, datacenter no Brasil.

## 1. DNS (registro.br)
Crie um registro **A** `academia` → IP do servidor (e **AAAA** se o servidor tiver IPv6).
Não altere o registro do domínio principal nem o MX (site e e-mail atuais continuam como estão).

## 2. No servidor (como root)
```bash
apt update && apt install -y git
git clone https://github.com/resgatecbv-boop/nexo-academy.git /opt/nexo-academy
cd /opt/nexo-academy
bash deploy/nexo.sh preparar-servidor
bash deploy/nexo.sh configurar     # pergunta endereço, e-mail, nome e senha
bash deploy/nexo.sh subir          # primeira vez leva alguns minutos
bash deploy/nexo.sh criar-dono
bash deploy/nexo.sh backup-diario
bash deploy/nexo.sh verificar
```
O HTTPS é emitido automaticamente (Let's Encrypt) no primeiro acesso, desde que o DNS já aponte para o servidor.

## Dia a dia
- `bash deploy/nexo.sh atualizar` – instala a versão mais nova do GitHub
- `bash deploy/nexo.sh status` / `logs app` / `logs worker` / `logs caddy`
- `bash deploy/nexo.sh backup` – backup na hora (volume `backups`)

## Domínios próprios das empresas
Depois de verificado por TXT na tela "Domínios", a empresa cria um registro A (ou CNAME para o endereço da plataforma)
e o certificado é emitido sozinho: o Caddy consulta `/api/tls/permitir`, que só autoriza domínios desta instalação.
