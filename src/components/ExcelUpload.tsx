
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Upload, Download, FileSpreadsheet, AlertCircle } from "lucide-react";
import { processExcelFile, downloadExcelTemplate, type ContactFromExcel } from "@/utils/excelProcessor";
import { toast } from "sonner";

interface ExcelUploadProps {
  isOpen: boolean;
  onClose: () => void;
  onContactsProcessed: (contacts: ContactFromExcel[]) => void;
  title?: string;
}

export function ExcelUpload({ isOpen, onClose, onContactsProcessed, title = "Importar Contatos" }: ExcelUploadProps) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewContacts, setPreviewContacts] = useState<ContactFromExcel[]>([]);
  const [showPreview, setShowPreview] = useState(false);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.name.endsWith('.xlsx') && !file.name.endsWith('.xls')) {
      toast.error("Por favor, selecione um arquivo Excel (.xlsx ou .xls)");
      return;
    }

    setIsProcessing(true);

    try {
      const contacts = await processExcelFile(file);
      
      if (contacts.length === 0) {
        toast.error("Nenhum contato válido encontrado no arquivo");
        return;
      }

      setPreviewContacts(contacts);
      setShowPreview(true);
      toast.success(`${contacts.length} contatos processados com sucesso!`);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmImport = () => {
    onContactsProcessed(previewContacts);
    setShowPreview(false);
    setPreviewContacts([]);
    onClose();
  };

  const resetUpload = () => {
    setShowPreview(false);
    setPreviewContacts([]);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            {title}
          </DialogTitle>
        </DialogHeader>

        {!showPreview ? (
          <div className="space-y-6">
            <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
              <Upload className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">
                Selecione um arquivo Excel
              </h3>
              <p className="text-gray-600 mb-4">
                Faça upload de um arquivo .xlsx ou .xls com os contatos
              </p>
              <Input
                type="file"
                accept=".xlsx,.xls"
                onChange={handleFileUpload}
                disabled={isProcessing}
                className="max-w-xs mx-auto"
              />
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-blue-600 mt-0.5" />
                <div>
                  <h4 className="font-medium text-blue-900 mb-2">Formato do arquivo:</h4>
                  <ul className="text-sm text-blue-800 space-y-1">
                    <li>• Coluna "nome" ou "Name" - Nome do contato</li>
                    <li>• Coluna "telefone" ou "phone" - Número do telefone</li>
                    <li>• Coluna "email" - Email (opcional)</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="flex justify-center">
              <Button
                variant="outline"
                onClick={downloadExcelTemplate}
                className="flex items-center gap-2"
              >
                <Download className="h-4 w-4" />
                Baixar Template de Exemplo
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-medium">
                Pré-visualização ({previewContacts.length} contatos)
              </h3>
              <Button variant="outline" onClick={resetUpload}>
                Carregar Outro Arquivo
              </Button>
            </div>

            <div className="max-h-60 overflow-y-auto border rounded-lg">
              <table className="w-full">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="px-4 py-2 text-left text-sm font-medium text-gray-900">Nome</th>
                    <th className="px-4 py-2 text-left text-sm font-medium text-gray-900">Telefone</th>
                    <th className="px-4 py-2 text-left text-sm font-medium text-gray-900">Email</th>
                  </tr>
                </thead>
                <tbody>
                  {previewContacts.slice(0, 10).map((contact, index) => (
                    <tr key={index} className="border-t">
                      <td className="px-4 py-2 text-sm">{contact.name}</td>
                      <td className="px-4 py-2 text-sm">{contact.phone}</td>
                      <td className="px-4 py-2 text-sm">{contact.email || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {previewContacts.length > 10 && (
                <div className="p-2 text-center text-sm text-gray-500 bg-gray-50">
                  ... e mais {previewContacts.length - 10} contatos
                </div>
              )}
            </div>

            <div className="flex gap-3 justify-end">
              <Button variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button onClick={handleConfirmImport}>
                Importar {previewContacts.length} Contatos
              </Button>
            </div>
          </div>
        )}

        {isProcessing && (
          <div className="text-center py-4">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
            <p className="mt-2 text-gray-600">Processando arquivo...</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
