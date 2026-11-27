
Passo 1: Mapear regras escondidas e efeitos colaterais entre telas

Esse prompt força a IA a rastrear onde uma ação na Tela A está mexendo em estado global, banco ou evento que afeta a Tela B.
Copie e cole para o agente:
"Analise os arquivos principais de rotas, telas/componentes e gerenciamento de estado deste projeto. Ignore estilo de código e tipagem. Crie um arquivo docs/MAPA_REALIDADE.md listando, de forma direta e técnica:
1. Todas as regras de negócio e validações ativas hoje no código.
2. Um mapa de 'Ação -> Efeito Colateral': para cada botão ou ação importante, liste exatamente o que ele altera no estado global, localStorage, API ou outras telas.
3. Aponte imediatamente qualquer inconsistência, estado duplicado, condição de corrida (race condition) ou ação que dispara efeitos em lugares inesperados."

Passo 2: Caçar bugs semânticos e "estados impossíveis"

Depois que o agente gerar o MAPA_REALIDADE.md, use esse arquivo para pedir uma auditoria focada em falhas de lógica (coisas que compilam, mas quebram o fluxo do usuário).
Copie e cole para o agente:
"Com base no docs/MAPA_REALIDADE.md e no código-fonte, aja como um engenheiro de QA sênior focado em falhas semânticas. Liste os 10 cenários mais prováveis onde o sistema compila e não dá erro de console, mas o comportamento para o usuário está errado ou inconsistente (ex: atualizar dado numa tela e outra mostrar dado velho, botão habilitado quando não deveria, fluxo quebrado ao voltar página). Para cada item, aponte o arquivo e a linha exata do problema."

Passo 3: Criar a rede de segurança (Testes E2E dos fluxos críticos)

Para parar de descobrir bug clicando na mão, mande o agente transformar os fluxos principais em testes reais de navegador (usando Playwright, por exemplo).
Copie e cole para o agente:
"Com base nos fluxos críticos mapeados em docs/MAPA_REALIDADE.md, configure o Playwright (se ainda não existir) e escreva testes E2E focados exclusivamente em comportamento entre telas (estilo Dado/Quando/Então). Priorize testar: quando o usuário executa a Ação X na Tela A, o estado e a interface na Tela B refletem a mudança corretamente. Não teste CSS ou textos estáticos; teste mudança de estado e regras de negócio."
