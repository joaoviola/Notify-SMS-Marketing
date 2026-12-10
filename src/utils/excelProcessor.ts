
import * as XLSX from 'xlsx';

export interface ContactFromExcel {
  name: string;
  phone: string;
  email?: string;
}

export const processExcelFile = (file: File): Promise<ContactFromExcel[]> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json(worksheet);
        
        const contacts: ContactFromExcel[] = (jsonData as Record<string, unknown>[]).map((row) => {
          // Tentar diferentes nomes de colunas possíveis
          const name = row.nome || row.Name || row.NOME || row.name || 
                      row.Nome || row.NAME || '';
          
          const phone = row.telefone || row.phone || row.TELEFONE || 
                       row.Phone || row.PHONE || row.numero || row.Telefone || '';
          
          const email = row.email || row.Email || row.EMAIL || 
                       row.e_mail || row['e-mail'] || '';
          
          return {
            name: String(name).trim(),
            phone: String(phone).trim(),
            email: email ? String(email).trim() : undefined
          };
        }).filter(contact => contact.name && contact.phone);
        
        resolve(contacts);
      } catch (error) {
        reject(new Error('Erro ao processar arquivo Excel. Verifique se o formato está correto.'));
      }
    };
    
    reader.onerror = () => {
      reject(new Error('Erro ao ler o arquivo'));
    };
    
    reader.readAsArrayBuffer(file);
  });
};

export const downloadExcelTemplate = () => {
  const templateData = [
    { nome: 'João Silva', telefone: '244123456789', email: 'joao@email.com' },
    { nome: 'Maria Santos', telefone: '244987654321', email: 'maria@email.com' }
  ];
  
  const worksheet = XLSX.utils.json_to_sheet(templateData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Contatos');
  
  XLSX.writeFile(workbook, 'template_contatos.xlsx');
};
