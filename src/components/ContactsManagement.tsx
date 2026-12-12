import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { exportarContatosExcel } from "@/lib/exportarContatos";
import {
  Users, Plus, Pencil, Trash2, UserPlus, Phone, Mail, Group, Upload,
  FolderPlus, FileDown, Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ExcelUpload } from "./ExcelUpload";
import { type ContactFromExcel } from "@/utils/excelProcessor";
import {
  getContacts,
  createContact,
  updateContact,
  deleteContact,
  deleteContactsBulk,
  countContactsOnlyInGroup,
  getContactGroups,
  createContactGroup,
  updateContactGroup,
  deleteContactGroup,
  getContactsByGroup,
  addContactToGroup,
  removeContactFromGroup,
  type Contact,
  type ContactGroup,
  createGroupFromContacts,
} from "@/services/supabaseApi";

export function ContactsManagement() {
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<ContactGroup | null>(null);
  const [contactForm, setContactForm] = useState({
    name: "",
    phone: "",
    email: ""
  });
  const [groupForm, setGroupForm] = useState({
    name: "",
    description: ""
  });
  const [showContactDialog, setShowContactDialog] = useState(false);
  const [showGroupDialog, setShowGroupDialog] = useState(false);
  const [showAddToGroupDialog, setShowAddToGroupDialog] = useState(false);
  const [showExcelUpload, setShowExcelUpload] = useState(false);
  const [showGroupExcelUpload, setShowGroupExcelUpload] = useState(false);
  const [selectedGroupForContact, setSelectedGroupForContact] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [groupToDelete, setGroupToDelete] = useState<ContactGroup | null>(null);
  // Criar grupo a partir do que esta selecionado
  const [showCreateFromSelection, setShowCreateFromSelection] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");

  const queryClient = useQueryClient();

  // Queries
  const { data: contacts = [], isLoading: loadingContacts } = useQuery({
    queryKey: ['contacts'],
    queryFn: getContacts,
  });

  const { data: groups = [], isLoading: loadingGroups } = useQuery({
    queryKey: ['contactGroups'],
    queryFn: getContactGroups,
  });

  const { data: groupContacts = [] } = useQuery({
    queryKey: ['groupContacts', selectedGroup?.id],
    queryFn: () => selectedGroup ? getContactsByGroup(selectedGroup.id) : [],
    enabled: !!selectedGroup,
  });

  // Mutations
  const createContactMutation = useMutation({
    mutationFn: createContact,
    onSuccess: () => {
      toast.success("Contato criado com sucesso!");
      setContactForm({ name: "", phone: "", email: "" });
      setShowContactDialog(false);
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao criar contato");
    },
  });

  const updateContactMutation = useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: Partial<Contact> }) =>
      updateContact(id, updates),
    onSuccess: () => {
      toast.success("Contato atualizado com sucesso!");
      setSelectedContact(null);
      setContactForm({ name: "", phone: "", email: "" });
      setShowContactDialog(false);
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao atualizar contato");
    },
  });

  const deleteContactMutation = useMutation({
    mutationFn: deleteContact,
    onSuccess: () => {
      toast.success("Contato excluído com sucesso!");
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      queryClient.invalidateQueries({ queryKey: ['groupContacts'] });
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao excluir contato");
    },
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: deleteContactsBulk,
    onSuccess: (count) => {
      toast.success(`${count} contato(s) excluído(s).`);
      setSelectedIds([]);
      setConfirmBulkDelete(false);
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      queryClient.invalidateQueries({ queryKey: ['groupContacts'] });
      queryClient.invalidateQueries({ queryKey: ['contactGroups'] });
    },
    onError: (error: Error) => toast.error(error.message || "Erro ao excluir contatos"),
  });

  const grupoDaSelecaoMutation = useMutation({
    mutationFn: () => createGroupFromContacts(newGroupName, selectedIds),
    onSuccess: (r) => {
      toast.success(`Grupo "${r.name}" com ${r.added} contato(s).`);
      setShowCreateFromSelection(false);
      setNewGroupName("");
      setSelectedIds([]);
      queryClient.invalidateQueries({ queryKey: ['contactGroups'] });
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  /** Baixa em Excel o que esta selecionado, ou a lista inteira. */
  const baixarExcel = (apenasSelecionados: boolean) => {
    const lista = apenasSelecionados
      ? contacts.filter((c) => selectedIds.includes(c.id))
      : contacts;
    try {
      exportarContatosExcel(lista, apenasSelecionados ? 'contatos-selecionados' : 'contatos');
      toast.success(`${lista.length} contato(s) exportado(s).`);
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  // Quantos contatos somem junto com o grupo (os que não estão em nenhum outro)
  const { data: orphanCount = 0 } = useQuery({
    queryKey: ['group-orphans', groupToDelete?.id],
    queryFn: () => groupToDelete ? countContactsOnlyInGroup(groupToDelete.id) : 0,
    enabled: !!groupToDelete,
  });

  const createGroupMutation = useMutation({
    mutationFn: createContactGroup,
    onSuccess: () => {
      toast.success("Grupo criado com sucesso!");
      setGroupForm({ name: "", description: "" });
      setShowGroupDialog(false);
      queryClient.invalidateQueries({ queryKey: ['contactGroups'] });
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao criar grupo");
    },
  });

  const updateGroupMutation = useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: Partial<ContactGroup> }) =>
      updateContactGroup(id, updates),
    onSuccess: () => {
      toast.success("Grupo atualizado com sucesso!");
      setSelectedGroup(null);
      setGroupForm({ name: "", description: "" });
      setShowGroupDialog(false);
      queryClient.invalidateQueries({ queryKey: ['contactGroups'] });
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao atualizar grupo");
    },
  });

  const deleteGroupMutation = useMutation({
    mutationFn: deleteContactGroup,
    onSuccess: () => {
      toast.success("Grupo excluído. Os contatos exclusivos dele também foram removidos.");
      setSelectedGroup(null);
      setGroupToDelete(null);
      queryClient.invalidateQueries({ queryKey: ['contactGroups'] });
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      queryClient.invalidateQueries({ queryKey: ['groupContacts'] });
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao excluir grupo");
    },
  });

  const addToGroupMutation = useMutation({
    mutationFn: ({ groupId, contactId }: { groupId: string; contactId: string }) =>
      addContactToGroup(groupId, contactId),
    onSuccess: () => {
      toast.success("Contato adicionado ao grupo!");
      setShowAddToGroupDialog(false);
      setSelectedGroupForContact("");
      queryClient.invalidateQueries({ queryKey: ['groupContacts'] });
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao adicionar contato ao grupo");
    },
  });

  const removeFromGroupMutation = useMutation({
    mutationFn: ({ groupId, contactId }: { groupId: string; contactId: string }) =>
      removeContactFromGroup(groupId, contactId),
    onSuccess: () => {
      toast.success("Contato removido do grupo!");
      queryClient.invalidateQueries({ queryKey: ['groupContacts'] });
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao remover contato do grupo");
    },
  });

  // Função para processar contatos do Excel
  const handleExcelContacts = async (excelContacts: ContactFromExcel[]) => {
    let successCount = 0;
    let errorCount = 0;

    for (const contact of excelContacts) {
      try {
        await createContact(contact);
        successCount++;
      } catch (error) {
        errorCount++;
      }
    }

    if (successCount > 0) {
      toast.success(`${successCount} contatos importados com sucesso!`);
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
    }
    
    if (errorCount > 0) {
      toast.error(`${errorCount} contatos falharam na importação`);
    }
  };

  // Função para processar contatos do Excel e adicionar ao grupo
  const handleGroupExcelContacts = async (excelContacts: ContactFromExcel[]) => {
    if (!selectedGroup) return;

    let successCount = 0;
    let errorCount = 0;

    for (const contact of excelContacts) {
      try {
        // Criar o contato primeiro
        const newContact = await createContact(contact);
        // Adicionar ao grupo
        await addContactToGroup(selectedGroup.id, newContact.id);
        successCount++;
      } catch (error) {
        errorCount++;
      }
    }

    if (successCount > 0) {
      toast.success(`${successCount} contatos importados e adicionados ao grupo!`);
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      queryClient.invalidateQueries({ queryKey: ['groupContacts'] });
    }
    
    if (errorCount > 0) {
      toast.error(`${errorCount} contatos falharam na importação`);
    }
  };

  const handleContactSubmit = () => {
    if (!contactForm.name.trim() || !contactForm.phone.trim()) {
      toast.error("Nome e telefone são obrigatórios");
      return;
    }

    if (selectedContact) {
      updateContactMutation.mutate({
        id: selectedContact.id,
        updates: contactForm
      });
    } else {
      createContactMutation.mutate(contactForm);
    }
  };

  const handleGroupSubmit = () => {
    if (!groupForm.name.trim()) {
      toast.error("Nome do grupo é obrigatório");
      return;
    }

    if (selectedGroup) {
      updateGroupMutation.mutate({
        id: selectedGroup.id,
        updates: groupForm
      });
    } else {
      createGroupMutation.mutate(groupForm);
    }
  };

  const handleEditContact = (contact: Contact) => {
    setSelectedContact(contact);
    setContactForm({
      name: contact.name,
      phone: contact.phone,
      email: contact.email || ""
    });
    setShowContactDialog(true);
  };

  const handleEditGroup = (group: ContactGroup) => {
    setSelectedGroup(group);
    setGroupForm({
      name: group.name,
      description: group.description || ""
    });
    setShowGroupDialog(true);
  };

  const resetContactForm = () => {
    setSelectedContact(null);
    setContactForm({ name: "", phone: "", email: "" });
  };

  const resetGroupForm = () => {
    setSelectedGroup(null);
    setGroupForm({ name: "", description: "" });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Gerenciamento de Contatos</h1>
        <p className="text-gray-600 mt-1">Gerencie seus contatos e grupos de contatos</p>
      </div>

      <Tabs defaultValue="contacts" className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="contacts">Contatos</TabsTrigger>
          <TabsTrigger value="groups">Grupos</TabsTrigger>
        </TabsList>

        <TabsContent value="contacts" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-5 w-5 marca-cor" />
                  Contatos ({contacts.length})
                  {selectedIds.length > 0 && (
                    <span className="text-sm font-normal marca-cor">
                      · {selectedIds.length} selecionado(s)
                    </span>
                  )}
                </CardTitle>
                <div className="flex gap-2">
                  {selectedIds.length > 0 && (
                    <>
                      <Button className="marca-botao" onClick={() => setShowCreateFromSelection(true)}>
                        <FolderPlus className="h-4 w-4 mr-2" />
                        Criar grupo ({selectedIds.length})
                      </Button>
                      <Button variant="outline" onClick={() => baixarExcel(true)}>
                        <FileDown className="h-4 w-4 mr-2" />
                        Baixar seleção
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={() => setConfirmBulkDelete(true)}
                        disabled={bulkDeleteMutation.isPending}
                      >
                        <Trash2 className="h-4 w-4 mr-2" />
                        Excluir {selectedIds.length}
                      </Button>
                    </>
                  )}
                  {selectedIds.length === 0 && contacts.length > 0 && (
                    <Button variant="outline" onClick={() => baixarExcel(false)}>
                      <FileDown className="h-4 w-4 mr-2" />
                      Baixar Excel
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    onClick={() => setShowExcelUpload(true)}
                  >
                    <Upload className="h-4 w-4 mr-2" />
                    Importar Excel
                  </Button>
                  <Dialog open={showContactDialog} onOpenChange={setShowContactDialog}>
                    <DialogTrigger asChild>
                      <Button onClick={resetContactForm}>
                        <Plus className="h-4 w-4 mr-2" />
                        Novo Contato
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>
                          {selectedContact ? "Editar Contato" : "Novo Contato"}
                        </DialogTitle>
                      </DialogHeader>
                      <div className="space-y-4">
                        <div>
                          <Label htmlFor="name">Nome *</Label>
                          <Input
                            id="name"
                            value={contactForm.name}
                            onChange={(e) => setContactForm({...contactForm, name: e.target.value})}
                            placeholder="Nome do contato"
                          />
                        </div>
                        <div>
                          <Label htmlFor="phone">Telefone *</Label>
                          <Input
                            id="phone"
                            value={contactForm.phone}
                            onChange={(e) => setContactForm({...contactForm, phone: e.target.value})}
                            placeholder="244123456789"
                          />
                        </div>
                        <div>
                          <Label htmlFor="email">Email</Label>
                          <Input
                            id="email"
                            type="email"
                            value={contactForm.email}
                            onChange={(e) => setContactForm({...contactForm, email: e.target.value})}
                            placeholder="email@exemplo.com"
                          />
                        </div>
                        <div className="flex gap-2">
                          <Button 
                            onClick={handleContactSubmit}
                            disabled={createContactMutation.isPending || updateContactMutation.isPending}
                            className="flex-1"
                          >
                            {selectedContact ? "Atualizar" : "Criar"}
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() => setShowContactDialog(false)}
                            className="flex-1"
                          >
                            Cancelar
                          </Button>
                        </div>
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {loadingContacts ? (
                <div className="text-center py-4">Carregando contatos...</div>
              ) : contacts.length === 0 ? (
                <div className="text-center py-8 text-gray-500">
                  <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>Nenhum contato encontrado</p>
                  <p className="text-sm">Clique em "Novo Contato" ou "Importar Excel" para começar</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">
                        <Checkbox
                          aria-label="Selecionar todos"
                          checked={selectedIds.length > 0 && selectedIds.length === contacts.length}
                          onCheckedChange={(checked) =>
                            setSelectedIds(checked ? contacts.map((c) => c.id) : [])
                          }
                        />
                      </TableHead>
                      <TableHead>Nome</TableHead>
                      <TableHead>Telefone</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {contacts.map((contact) => (
                      <TableRow key={contact.id} data-state={selectedIds.includes(contact.id) ? "selected" : undefined}>
                        <TableCell>
                          <Checkbox
                            aria-label={`Selecionar ${contact.name}`}
                            checked={selectedIds.includes(contact.id)}
                            onCheckedChange={(checked) =>
                              setSelectedIds((prev) =>
                                checked ? [...prev, contact.id] : prev.filter((id) => id !== contact.id),
                              )
                            }
                          />
                        </TableCell>
                        <TableCell className="font-medium">{contact.name}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <Phone className="h-4 w-4 text-gray-500" />
                            {contact.phone}
                          </div>
                        </TableCell>
                        <TableCell>
                          {contact.email && (
                            <div className="flex items-center gap-1">
                              <Mail className="h-4 w-4 text-gray-500" />
                              {contact.email}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleEditContact(contact)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Dialog>
                              <DialogTrigger asChild>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setSelectedContact(contact);
                                    setShowAddToGroupDialog(true);
                                  }}
                                >
                                  <UserPlus className="h-4 w-4" />
                                </Button>
                              </DialogTrigger>
                            </Dialog>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => deleteContactMutation.mutate(contact.id)}
                              disabled={deleteContactMutation.isPending}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="groups" className="space-y-4">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2">
                    <Group className="h-5 w-5 marca-cor" />
                    Grupos ({groups.length})
                  </CardTitle>
                  <Dialog open={showGroupDialog} onOpenChange={setShowGroupDialog}>
                    <DialogTrigger asChild>
                      <Button onClick={resetGroupForm}>
                        <Plus className="h-4 w-4 mr-2" />
                        Novo Grupo
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>
                          {selectedGroup ? "Editar Grupo" : "Novo Grupo"}
                        </DialogTitle>
                      </DialogHeader>
                      <div className="space-y-4">
                        <div>
                          <Label htmlFor="groupName">Nome do Grupo *</Label>
                          <Input
                            id="groupName"
                            value={groupForm.name}
                            onChange={(e) => setGroupForm({...groupForm, name: e.target.value})}
                            placeholder="Nome do grupo"
                          />
                        </div>
                        <div>
                          <Label htmlFor="groupDescription">Descrição</Label>
                          <Textarea
                            id="groupDescription"
                            value={groupForm.description}
                            onChange={(e) => setGroupForm({...groupForm, description: e.target.value})}
                            placeholder="Descrição do grupo (opcional)"
                            rows={3}
                          />
                        </div>
                        <div className="flex gap-2">
                          <Button 
                            onClick={handleGroupSubmit}
                            disabled={createGroupMutation.isPending || updateGroupMutation.isPending}
                            className="flex-1"
                          >
                            {selectedGroup ? "Atualizar" : "Criar"}
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() => setShowGroupDialog(false)}
                            className="flex-1"
                          >
                            Cancelar
                          </Button>
                        </div>
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
              </CardHeader>
              <CardContent>
                {loadingGroups ? (
                  <div className="text-center py-4">Carregando grupos...</div>
                ) : groups.length === 0 ? (
                  <div className="text-center py-8 text-gray-500">
                    <Group className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>Nenhum grupo encontrado</p>
                    <p className="text-sm">Clique em "Novo Grupo" para começar</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {groups.map((group) => (
                      <div
                        key={group.id}
                        className={`p-3 border rounded-lg cursor-pointer transition-colors ${
                          selectedGroup?.id === group.id
                            ? "border-blue-500 bg-blue-50"
                            : "border-gray-200 hover:bg-gray-50"
                        }`}
                        onClick={() => setSelectedGroup(group)}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <h4 className="font-medium">{group.name}</h4>
                            {group.description && (
                              <p className="text-sm text-gray-600">{group.description}</p>
                            )}
                          </div>
                          <div className="flex gap-1">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleEditGroup(group);
                              }}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setGroupToDelete(group);
                              }}
                              disabled={deleteGroupMutation.isPending}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {selectedGroup && (
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle>
                      Contatos em "{selectedGroup.name}" ({groupContacts.length})
                    </CardTitle>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowGroupExcelUpload(true)}
                    >
                      <Upload className="h-4 w-4 mr-2" />
                      Importar Excel
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  {groupContacts.length === 0 ? (
                    <div className="text-center py-8 text-gray-500">
                      <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
                      <p>Nenhum contato neste grupo</p>
                      <p className="text-sm">Use "Importar Excel" para adicionar contatos em massa</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {groupContacts.map((contact) => (
                        <div
                          key={contact.id}
                          className="flex items-center justify-between p-2 border rounded"
                        >
                          <div>
                            <p className="font-medium">{contact.name}</p>
                            <p className="text-sm text-gray-600">{contact.phone}</p>
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => removeFromGroupMutation.mutate({
                              groupId: selectedGroup.id,
                              contactId: contact.id
                            })}
                            disabled={removeFromGroupMutation.isPending}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* Dialog para adicionar contato ao grupo */}
      <Dialog open={showAddToGroupDialog} onOpenChange={setShowAddToGroupDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adicionar ao Grupo</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Contato: {selectedContact?.name}</Label>
            </div>
            <div>
              <Label htmlFor="groupSelect">Selecionar Grupo</Label>
              <Select value={selectedGroupForContact} onValueChange={setSelectedGroupForContact}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione um grupo" />
                </SelectTrigger>
                <SelectContent>
                  {groups.map((group) => (
                    <SelectItem key={group.id} value={group.id}>
                      {group.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2">
              <Button
                onClick={() => {
                  if (selectedContact && selectedGroupForContact) {
                    addToGroupMutation.mutate({
                      groupId: selectedGroupForContact,
                      contactId: selectedContact.id
                    });
                  }
                }}
                disabled={!selectedGroupForContact || addToGroupMutation.isPending}
                className="flex-1"
              >
                Adicionar
              </Button>
              <Button
                variant="outline"
                onClick={() => setShowAddToGroupDialog(false)}
                className="flex-1"
              >
                Cancelar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Excel Upload Dialogs */}
      <ExcelUpload
        isOpen={showExcelUpload}
        onClose={() => setShowExcelUpload(false)}
        onContactsProcessed={handleExcelContacts}
        title="Importar Contatos do Excel"
      />

      <ExcelUpload
        isOpen={showGroupExcelUpload}
        onClose={() => setShowGroupExcelUpload(false)}
        onContactsProcessed={handleGroupExcelContacts}
        title={`Importar Contatos para "${selectedGroup?.name}"`}
      />

      {/* Exclusão em massa de contatos */}
      {/* Criar grupo com o que esta selecionado */}
      <Dialog open={showCreateFromSelection} onOpenChange={setShowCreateFromSelection}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Criar grupo com a seleção</DialogTitle>
            <DialogDescription>
              {selectedIds.length} contato(s) entram neste grupo. Se já existir um
              grupo com o mesmo nome, eles são adicionados nele.
            </DialogDescription>
          </DialogHeader>
          <div>
            <Label htmlFor="novo-grupo">Nome do grupo</Label>
            <Input
              id="novo-grupo"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="Clientes de Luanda, Lista de dezembro…"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newGroupName.trim()) grupoDaSelecaoMutation.mutate();
              }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreateFromSelection(false)}>Cancelar</Button>
            <Button
              className="marca-botao"
              disabled={!newGroupName.trim() || grupoDaSelecaoMutation.isPending}
              onClick={() => grupoDaSelecaoMutation.mutate()}
            >
              {grupoDaSelecaoMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Criar grupo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmBulkDelete} onOpenChange={setConfirmBulkDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Excluir {selectedIds.length} contato(s)?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Os contatos saem da lista e de todos os grupos em que estiverem.
              Está ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => bulkDeleteMutation.mutate(selectedIds)}
              disabled={bulkDeleteMutation.isPending}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Exclusão de grupo: leva junto os contatos exclusivos dele */}
      <AlertDialog open={groupToDelete !== null} onOpenChange={(o) => !o && setGroupToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir o grupo "{groupToDelete?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              {orphanCount > 0 ? (
                <>
                  <strong>{orphanCount} contato(s)</strong> pertencem apenas a este grupo e
                  serão <strong>apagados junto com ele</strong>. Contatos que também estão
                  em outros grupos são preservados.
                </>
              ) : (
                "Nenhum contato será perdido: todos os membros deste grupo também pertencem a outros grupos."
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => groupToDelete && deleteGroupMutation.mutate(groupToDelete.id)}
              disabled={deleteGroupMutation.isPending}
            >
              Excluir grupo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
