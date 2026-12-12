# Caixa do Restaurante: como colocar no ar (grátis)

O app tem duas partes, ambas gratuitas e sem cartão de crédito:

- **GitHub Pages** hospeda os arquivos do app (o "site" que vira app no celular).
- **Firebase** (plano Spark, gratuito) guarda as contas de login e os lançamentos, e sincroniza entre os aparelhos.

Tempo estimado: 20 a 30 minutos, uma vez só. Quem faz é o administrador (ou o dono).

Dica: antes de configurar, dá para abrir o `index.html` num servidor qualquer e ver o app em **modo demonstração** (enquanto o `firebase-config.js` tiver `COLE_AQUI`).

## 1. Criar o projeto no Firebase

1. Acesse https://console.firebase.google.com e entre com uma conta Google.
2. **Criar projeto** > nome `caixa-restaurante` > pode desativar o Google Analytics > Criar.
3. O plano já vem como **Spark (gratuito)**. Não precisa mudar.

## 2. Ativar o login por e-mail e senha

1. Menu **Criação** > **Authentication** > **Vamos começar**.
2. Aba **Método de login** > **E-mail/senha** > ativar a primeira opção > Salvar.
3. Ainda em **Método de login** > **Adicionar novo provedor** > **Google** > Ativar > escolha o e-mail de suporte > Salvar.

Assim cada pessoa pode entrar com a conta Google (um toque, sem senha nova) ou com e-mail e senha. Para as permissões vale o e-mail: o funcionário tem que entrar com o mesmo e-mail que o dono liberou.

## 3. Criar o banco de dados

1. Menu **Criação** > **Firestore Database** > **Criar banco de dados**.
2. Local: **southamerica-east1 (São Paulo)**.
3. Escolha **Iniciar no modo de produção** > Criar.
4. Aba **Regras**: apague tudo e cole o conteúdo do arquivo `firestore.rules`.
5. Na linha `function emailsDonos() { return ['email-do-adm@gmail.com', 'email-do-dono@gmail.com']; }`, troque pelos e-mails de quem tem acesso total (o administrador e o dono), em minúsculas. Para incluir mais alguém com acesso total, é só adicionar outro e-mail na lista.
6. **Publicar**.

Os funcionários **não** entram nas regras: o dono ou o administrador libera cada um dentro do app, em **Ajustes**.

## 4. Pegar a configuração do app

1. Engrenagem ao lado de "Visão geral do projeto" > **Configurações do projeto**.
2. Em **Seus apps**, clique no ícone **</>** (Web) > apelido `caixa` > Registrar app (não marque Hosting).
3. Abra o arquivo `firebase-config.js` e:
   - cole os valores do bloco `firebaseConfig` no lugar dos `COLE_AQUI`;
   - na linha `emailsDonos`, coloque os mesmos e-mails do passo 3.

## 5. Publicar no GitHub Pages

1. Crie uma conta em https://github.com (se não tiver).
2. **New repository** > nome `caixa-restaurante` > **Public** > Create.
3. **Add file** > **Upload files** > arraste todos os arquivos desta pasta > **Commit changes**.
4. **Settings** > **Pages** > em Branch escolha `main` e pasta `/ (root)` > Save.
5. Em 1 ou 2 minutos o app fica em `https://SEU-USUARIO.github.io/caixa-restaurante/`.
6. **Importante:** volte no Firebase > **Authentication** > **Configurações** > **Domínios autorizados** > **Adicionar domínio** > `SEU-USUARIO.github.io`. Sem isso o login não funciona.

O repositório público mostra o código e a configuração do Firebase. Isso é normal e seguro: quem decide quem lê e grava são as regras do passo 3.

## 6. Primeiro acesso

1. O **dono** abre o link e toca em **Entrar com Google** (ou **Criar conta** com e-mail e senha, e confirma o e-mail pelo link recebido).
2. O dono ou o administrador vai em **Ajustes** > **Quem pode usar o app** e coloca o e-mail de cada funcionário.
3. Cada **funcionário** abre o link e entra com **Google** ou cria a conta com aquele mesmo e-mail.

Se no iPhone, com o app instalado na tela inicial, o login com Google não abrir, entre pelo Safari uma vez ou use e-mail e senha.

## 7. Instalar no celular

- **Android (Chrome):** abra o link > menu ⋮ > **Instalar app** (ou **Adicionar à tela inicial**).
- **iPhone (Safari):** abra o link > botão **Compartilhar** > **Adicionar à Tela de Início**.
- **Computador (Chrome ou Edge):** ícone de instalar na barra de endereço, ou só use pelo navegador.

## O que cada um vê

| | Dono e administrador | Funcionário |
|---|---|---|
| Lançar entrada e saída | ✓ | ✓ (só com data de hoje) |
| Corrigir ou excluir lançamento | todos | só os que ele lançou, no mesmo dia |
| Fechar o caixa do dia | ✓ | ✓ |
| Devedores (fiado): anotar e receber | ✓ | ✓ (excluir só o dono) |
| Resumo do mês, gráficos, planilha | ✓ | — |
| Contas a pagar e gastos fixos | ✓ | — |
| Salários | ✓ | — (bloqueado no banco de dados) |
| Categorias, taxas e quem tem acesso | ✓ | — |

## Como o app funciona

- **Formas de recebimento:** dinheiro, Pix, débito, crédito e vale-refeição.
- **Perda com taxas:** em **Ajustes > Taxas**, o dono digita a % que a maquininha ou o vale cobra em cada forma. No **Resumo do mês** o app mostra quanto foi perdido em cada uma (valor recebido × taxa ÷ 100), a % total perdida e o lucro já descontando as taxas.
- **Devedores (fiado):** aba **Fiado**. Cadastre a pessoa com quanto deve e a data combinada. Dá para anotar mais fiado, registrar pagamento (que entra sozinho no caixa como "Fiado recebido") e ver o histórico. Com o histórico aberto, o botão **Exportar PDF** gera o extrato só daquela pessoa: no celular abre o Compartilhar (dá para mandar direto no WhatsApp); no computador, baixa o arquivo. A lista mostra o último pagamento e quem está atrasado.
- **Tipos de gasto:** cada saída é "Do dia a dia", "Fixo do mês" ou "Imprevisto". Salários entram como um quarto tipo, pela aba Contas. Cada categoria já sugere o tipo (dá para mudar em Ajustes).
- **Gastos fixos:** cadastre uma vez (aluguel, luz…) com o dia do vencimento. Todo mês eles aparecem para marcar como pagos, e o valor pode ser ajustado na hora (conta de luz muda todo mês).
- **Salários:** cadastre cada funcionário com o salário e o dia de pagamento. Dá para pagar o salário ou dar um vale; o app mostra quanto falta.
- **Fechar caixa:** o app calcula quanto deveria ter na gaveta (troco + entradas em dinheiro − saídas em dinheiro) e mostra se sobrou ou faltou. O que ficou na gaveta vira o troco do dia seguinte automaticamente. Pagamentos de salário não entram nessa conta.
- **Sem internet:** o lançamento fica salvo no aparelho e sobe sozinho quando a conexão voltar.
- **Baixar planilha** (aba Mês) gera um arquivo do mês que abre no Excel ou no Google Planilhas.
- **Backup (Ajustes, dono e administrador):** **Baixar planilha completa (Excel)** gera um .xlsx com uma aba para cada parte (lançamentos, salários, fechamentos, devedores, contas, fixos, funcionários, configurações). **Baixar arquivo para restaurar (.json)** guarda tudo num arquivo que o app sabe ler de volta. Faça os dois uma vez por semana e guarde no Google Drive; o app avisa na tela Hoje quando passar de 7 dias.
- **Restaurar backup:** Ajustes > Backup > Restaurar um backup > escolha o .json > toque duas vezes em Restaurar. Os registros do arquivo voltam (substituindo os iguais); o que foi lançado depois do backup continua lá.

## Atualizar o app depois

1. Suba os arquivos alterados no GitHub (Add file > Upload files, substituindo).
2. No `sw.js`, aumente o número em `caixa-rest-v2` (para `caixa-rest-v3` e assim por diante). Sem isso, alguns celulares continuam mostrando a versão antiga.

## Limites do plano gratuito

O Firestore grátis permite por dia 50 mil leituras e 20 mil gravações, com 1 GB de armazenamento. Um restaurante com 3 pessoas fica muito abaixo disso. Se um dia passar, o Firebase só bloqueia até o dia seguinte; no plano Spark ele nunca cobra.
