# Recuperação de senha da dona (sem e-mail ainda)

Decisão de 12/12/2026, a partir do teste lógico nº 11: funcionário a gestão
redefine, mas a dona da conta não tinha caminho na tela de login.

## O problema

Ainda não há domínio próprio nem serviço de e-mail transacional. Um botão
"enviar link por e-mail" que não envia nada é pior que não ter botão: a dona
fica esperando um e-mail que nunca chega.

## O caminho implementado

Mesmo canal já usado pelo código de instalação: **o log do servidor**.

1. No login, **"Esqueci minha senha"** abre a tela de recuperação, que explica
   honestamente que ainda não há envio por e-mail.
2. A pessoa informa o e-mail da conta e toca em **"Gerar código de
   recuperação"** (`POST /api/auth/forgot-password`).
3. O servidor gera um código curto (`ABCD-2345`, sem letras/números que
   confundem ao ditar), guarda **só o hash** na tabela `password_resets`,
   válido por **30 minutos**, de **uso único**, e imprime o código no log do
   servidor. Quem administra a hospedagem (suporte) entrega o código para a
   dona por um canal confiável.
4. A dona digita e-mail + código + nova senha na mesma tela
   (`POST /api/auth/reset-password`). A senha troca, o código é apagado e
   **todas as sessões abertas são derrubadas**.

## Proteções

- A resposta do passo 2 é **idêntica exista ou não a conta** (não revela quem
  tem cadastro).
- Pedir um código novo **invalida o anterior**; só existe um código vivo por
  conta.
- **5 tentativas erradas queimam o código**; depois, só um novo pedido.
- Limite de pedidos/tentativas por IP + e-mail (15 minutos).
- Conta demo nunca entra nesse fluxo (não tem senha de verdade para recuperar).
- Tudo fica na auditoria (`auth.password_reset_requested`,
  `auth.password_reset_failed`, `auth.password_reset_done`), sem registrar o
  código.

## Quando o domínio e o e-mail existirem

Trocar só o canal de entrega: o mesmo código (ou um link com token) passa a ir
para o e-mail da conta, e a impressão no log é removida. A tela e as rotas
continuam as mesmas; muda o texto que hoje avisa que o código vem pelo suporte.
