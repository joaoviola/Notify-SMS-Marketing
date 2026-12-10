// Geração da ficha do cliente em PDF, para relatório e arquivo.

import { jsPDF } from 'jspdf';
import type { UserDetail } from '@/services/adminApi';

const TYPE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  user: 'Cliente',
};

const SENDER_STATUS: Record<string, string> = {
  pending: 'Pendente',
  approved: 'Aprovado',
  rejected: 'Rejeitado',
  suspended: 'Suspenso',
};

const MARGIN = 18;
const LINE = 6;

export interface FichaOptions {
  brandName?: string;
  brandSlogan?: string;
}

export function gerarFichaPdf(data: UserDetail, options: FichaOptions = {}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const largura = doc.internal.pageSize.getWidth();
  const alturaPagina = doc.internal.pageSize.getHeight();
  let y = MARGIN;

  /** Quebra a página antes de escrever perto do rodapé. */
  const garantirEspaco = (necessario = LINE) => {
    if (y + necessario > alturaPagina - MARGIN) {
      doc.addPage();
      y = MARGIN;
    }
  };

  const titulo = (texto: string) => {
    garantirEspaco(12);
    y += 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(37, 99, 235);
    doc.text(texto.toUpperCase(), MARGIN, y);
    y += 2;
    doc.setDrawColor(226, 232, 240);
    doc.line(MARGIN, y, largura - MARGIN, y);
    y += LINE;
  };

  const linha = (rotulo: string, valor: unknown) => {
    garantirEspaco();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(rotulo, MARGIN, y);
    doc.setTextColor(15, 23, 42);
    doc.text(String(valor ?? '—'), MARGIN + 58, y);
    y += LINE;
  };

  // ---- Cabeçalho ----------------------------------------------------------
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, largura, 26, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text(options.brandName ?? 'Notify', MARGIN, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(options.brandSlogan ?? 'SMS Marketing', MARGIN, 19);

  doc.setFontSize(9);
  doc.text('Ficha do cliente', largura - MARGIN, 13, { align: 'right' });
  doc.text(
    new Date().toLocaleDateString('pt-BR'),
    largura - MARGIN, 19, { align: 'right' },
  );

  y = 38;

  // ---- Identificação ------------------------------------------------------
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(data.profile.full_name ?? 'Sem nome', MARGIN, y);
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(
    [
      TYPE_LABELS[data.profile.user_type] ?? data.profile.user_type,
      data.profile.is_active ? 'Conta ativa' : 'Conta inativa',
    ].join('  ·  '),
    MARGIN, y,
  );
  y += 4;

  titulo('Identificação');
  linha('E-mail', data.profile.email);
  linha('Telefone', data.profile.phone);
  linha('Empresa', data.profile.company_name);
  linha('Cliente desde', new Date(data.profile.created_at).toLocaleDateString('pt-BR'));

  // ---- Créditos -----------------------------------------------------------
  titulo('Créditos');
  linha('Saldo atual', Number(data.credits.balance).toLocaleString('pt-BR'));
  linha('Consumo em 30 dias', Number(data.credits.spent_30d).toLocaleString('pt-BR'));

  // ---- Mensagens ----------------------------------------------------------
  titulo('Mensagens');
  linha('Total enviado', data.messages.total);
  linha('Entregues', data.messages.delivered);
  linha('Com falha', data.messages.failed);
  linha('Agendadas', data.messages.scheduled);
  linha('Bloqueadas por conteúdo', data.messages.blocked);
  linha(
    'Último envio',
    data.messages.last_sent_at
      ? new Date(data.messages.last_sent_at).toLocaleString('pt-BR')
      : 'nunca',
  );

  // ---- Remetentes ---------------------------------------------------------
  titulo('Remetentes');
  if (data.senders.length === 0) {
    linha('Nenhum remetente', '—');
  } else {
    data.senders.forEach((sender) => {
      linha(
        sender.sender_name,
        [
          SENDER_STATUS[sender.status] ?? sender.status,
          sender.phone_number,
          sender.is_system_default ? 'padrão do sistema' : sender.is_default ? 'padrão' : null,
        ].filter(Boolean).join(' · '),
      );
    });
  }

  // ---- Contatos e integrações --------------------------------------------
  titulo('Contatos e integrações');
  linha('Contatos', data.contacts.total);
  linha('Grupos', data.contacts.groups);
  linha('Webhooks ativos', `${data.webhooks.active} de ${data.webhooks.total}`);

  // ---- Mensagens recentes -------------------------------------------------
  if (data.recent_messages.length > 0) {
    titulo('Últimas mensagens');

    doc.setFontSize(8);
    data.recent_messages.slice(0, 10).forEach((mensagem) => {
      garantirEspaco(5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        new Date(mensagem.created_at).toLocaleDateString('pt-BR'),
        MARGIN, y,
      );
      doc.setTextColor(15, 23, 42);
      doc.text(mensagem.recipient ?? '—', MARGIN + 20, y);
      doc.text(mensagem.status, MARGIN + 52, y);
      // Trunca o texto para não invadir a margem direita
      const texto = doc.splitTextToSize(mensagem.message_text, largura - MARGIN - 82)[0] ?? '';
      doc.text(texto, MARGIN + 78, y);
      y += 5;
    });
  }

  // ---- LGPD ---------------------------------------------------------------
  if (data.deletion_request) {
    titulo('Privacidade');
    linha('Pedido de exclusão', data.deletion_request.status);
    linha(
      'Solicitado em',
      new Date(data.deletion_request.requested_at).toLocaleString('pt-BR'),
    );
  }

  // ---- Rodapé em todas as páginas ----------------------------------------
  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Documento gerado em ${new Date().toLocaleString('pt-BR')}`,
      MARGIN, alturaPagina - 10,
    );
    doc.text(
      `${i} / ${paginas}`,
      largura - MARGIN, alturaPagina - 10, { align: 'right' },
    );
  }

  const nome = (data.profile.full_name ?? data.profile.user_id)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();

  doc.save(`ficha-${nome}.pdf`);
}
