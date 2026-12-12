// Exportação de contatos para Excel.
//
// Serve a lista inteira, uma seleção ou um grupo — é sempre a mesma tabela,
// só muda o que entra. Evita o trabalho de copiar linha a linha para depois
// importar noutro lado.

import * as XLSX from 'xlsx';

export interface ContatoExportavel {
  name: string;
  phone: string;
  email?: string | null;
  webhook_event_type?: string | null;
  created_at?: string;
}

/** De onde veio o contato, em português, a partir da etiqueta técnica. */
const origemLegivel = (etiqueta?: string | null): string => {
  if (!etiqueta) return 'Manual';
  if (etiqueta.startsWith('funnel:')) return `Automação: ${etiqueta.slice(7)}`;
  if (etiqueta === 'excel_import') return 'Importação Excel';
  return etiqueta;
};

/**
 * Gera e baixa um .xlsx com os contatos.
 *
 * @param nomeBase vira o nome do ficheiro e da aba
 */
export function exportarContatosExcel(
  contatos: ContatoExportavel[],
  nomeBase = 'contatos',
): void {
  if (contatos.length === 0) {
    throw new Error('Não há contatos para exportar.');
  }

  const linhas = contatos.map((c) => ({
    Nome: c.name ?? '',
    Telefone: c.phone ?? '',
    'E-mail': c.email ?? '',
    Origem: origemLegivel(c.webhook_event_type),
    'Cadastrado em': c.created_at
      ? new Date(c.created_at).toLocaleString('pt-BR')
      : '',
  }));

  const folha = XLSX.utils.json_to_sheet(linhas);

  // Largura das colunas pelo conteúdo, senão tudo sai espremido
  folha['!cols'] = [
    { wch: 28 }, { wch: 18 }, { wch: 28 }, { wch: 24 }, { wch: 20 },
  ];

  const livro = XLSX.utils.book_new();
  // O Excel recusa nome de aba acima de 31 caracteres ou com : \ / ? * [ ]
  const aba = nomeBase.replace(/[:\\/?*[\]]/g, '-').slice(0, 31) || 'Contatos';
  XLSX.utils.book_append_sheet(livro, folha, aba);

  const ficheiro = nomeBase
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase() || 'contatos';

  XLSX.writeFile(livro, `${ficheiro}.xlsx`);
}
