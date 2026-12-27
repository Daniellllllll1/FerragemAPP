# Identidade Ferragem Anschau

## Goal
Exibir nome Ferragem Anschau e logo fornecida no cabeçalho e ícones.

## Architecture
Reutilizar build esbuild/resvg existente para incorporar PNG e gerar ícones PWA. Preservar armazenamento, identificadores internos e dados existentes.

## Tech Stack
JavaScript, HTML, Node.js, esbuild e resvg.

## Responsáveis
Humano: identidade e publicação. Agente: implementação e testes locais.

## Tarefas
1. Criar tests/marca.test.js e executar `node --test tests/marca.test.js`, esperando falha inicial.
2. Adicionar src/logo.png; ajustar build.mjs, src/index.html, src/manifest.webmanifest, títulos em src/app.js e src/telas.js.
3. Executar `npm run build`, `npm run lint` e testes; revisar diff.

## Critérios de aceite
AC-001: Nome e logo atualizados.
- Scenario: app gerado aberto.
- Action: carregar página.
- Expected: Ferragem Anschau no cabeçalho/título/manifesto e imagem fornecida.
- Must not: alterar dados ou login existentes.
- Verification: testes de identidade e build.
- Priority: Required

AC-002: Ícones gerados.
- Scenario: imagem PNG disponível.
- Action: executar build.
- Expected: PNGs de 192 e 512 pixels.
- Verification: leitura das dimensões.
- Priority: Required

## Definition of Done
- Build e testes da identidade passando.
- Revisão realizada e limitações reportadas.
- Commit e publicação somente sob autorização explícita.
