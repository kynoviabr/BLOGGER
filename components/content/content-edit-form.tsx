"use client";

import * as React from "react";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Sparkles,
  ExternalLink,
  ShieldCheck,
  Image as ImageIcon,
  Send,
  Zap,
  Tag as TagIcon,
  Search,
  CalendarClock,
  X,
  RefreshCw,
  AlertTriangle,
} from "lucide-react";
import { ContentItemWithRelations } from "@/types/content";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { SUPPORTED_LANGUAGES, getLanguageConfig } from "@/config/languages";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDate } from "@/lib/utils";
import {
  scheduleContentAction,
  sendReviewedToCalendarAction,
  unscheduleContentAction,
  updateContentAction,
} from "@/app/actions/content";
import { backfillMonetizationAction } from "@/app/actions/monetization";

interface ContentEditFormProps {
  content: ContentItemWithRelations;
}

export function ContentEditForm({ content: initialContent }: ContentEditFormProps) {
  const router = useRouter();
  const [content, setContent] = useState<ContentItemWithRelations>(initialContent);
  const [formData, setFormData] = useState({
    title: initialContent.title,
    slug: initialContent.slug,
    excerpt: initialContent.excerpt || "",
    body: initialContent.body || "",
    seo_title: initialContent.seo_title || "",
    meta_description: initialContent.meta_description || "",
    focus_keyword: initialContent.focus_keyword || "",
    tags: Array.isArray(initialContent.tags) ? initialContent.tags.join(", ") : "",
    status: initialContent.status,
  });

  // Feedback e Loading States
  const [isSaving, startSaving] = useTransition();
  const [isGeneratingText, setIsGeneratingText] = useState(false);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isBackfilling, setIsBackfilling] = useState(false);
  const [isScheduling, setIsScheduling] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [scheduledAt, setScheduledAt] = useState<string | null>(initialContent.editorial_calendar?.scheduled_at ?? null);
  const [scheduleInput, setScheduleInput] = useState<string>("");
  const [showOtherDate, setShowOtherDate] = useState(false);
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [imageScene, setImageScene] = useState("");
  const [referenceImage, setReferenceImage] = useState<string | null>(null);
  const [readyImage, setReadyImage] = useState<string | null>(null);
  const [selectedGenerationLanguage, setSelectedGenerationLanguage] = useState<string>(
    initialContent.language || "pt-BR"
  );
  const [notification, setNotification] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const showNotification = (type: "success" | "error", message: string) => {
    setNotification({ type, message });
    if (type === "success") {
      setTimeout(() => setNotification(null), 6000);
    }
  };

  // 1. Salvar alterações manuais do formulário
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotification(null);

    startSaving(async () => {
      try {
        const payload = {
          ...formData,
          tags: formData.tags ? formData.tags.split(",").map((t) => t.trim()).filter(Boolean) : [],
        };
        const result = await updateContentAction(content.id, null, payload);
        if (result.success) {
          showNotification("success", "Artigo salvo com sucesso!");
          router.refresh();
        } else {
          showNotification("error", result.error || "Falha ao salvar artigo.");
        }
      } catch (err) {
        showNotification("error", err instanceof Error ? err.message : "Erro ao salvar.");
      }
    });
  };

  // 2. Disparar Endpoint de Geração de Artigo com IA
  const handleGenerateText = async (languageToUse?: string) => {
    const lang = languageToUse || selectedGenerationLanguage || content.language || "pt-BR";
    setNotification(null);
    setIsGeneratingText(true);

    try {
      const res = await fetch(`/api/content/${content.id}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: lang }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Falha ao gerar artigo com IA.");
      }

      showNotification("success", "Geração iniciada no Supabase. Você pode continuar usando o painel.");

      let updated: ContentItemWithRelations | null = null;
      for (let attempt = 0; attempt < 90; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const statusResponse = await fetch(`/api/jobs/${data.jobId}`, { cache: "no-store" });
        const statusData = await statusResponse.json();
        if (!statusResponse.ok || !statusData.success) {
          throw new Error(statusData.error || "Falha ao acompanhar a geração.");
        }
        const job = statusData.job;
        if (job.status === "completed") {
          updated = job.result?.content as ContentItemWithRelations | null;
          break;
        }
        if (job.status === "dead_letter" || job.status === "cancelled") {
          throw new Error(job.last_error || "A geração não pôde ser concluída.");
        }
      }
      if (!updated) {
        throw new Error("A geração continua em processamento. Atualize a página em alguns instantes.");
      }

      setContent((prev) => ({
        ...prev,
        title: updated.title,
        slug: updated.slug,
        meta_description: updated.meta_description,
        body: updated.body,
        status: updated.status,
        focus_keyword: updated.focus_keyword,
        tags: updated.tags,
        language: lang,
      }));
      setFormData((prev) => ({
        ...prev,
        title: updated.title,
        slug: updated.slug,
        meta_description: updated.meta_description || "",
        seo_title: updated.seo_title || "",
        excerpt: updated.excerpt || "",
        body: updated.body,
        status: updated.status,
        focus_keyword: updated.focus_keyword || "",
        tags: Array.isArray(updated.tags) ? updated.tags.join(", ") : (updated.tags || ""),
      }));

      const langInfo = getLanguageConfig(lang);
      showNotification(
        "success",
        `Artigo gerado no Supabase em ${langInfo.name} (${langInfo.flag}) e enviado para revisão.`
      );
      router.refresh();
    } catch (err) {
      showNotification("error", err instanceof Error ? err.message : "Erro ao gerar artigo com IA.");
    } finally {
      setIsGeneratingText(false);
    }
  };

  // 3. Disparar Endpoint de Geração de Imagem de Destaque
  // Reduz a foto de referência no navegador (máx. 1280 px, JPEG) antes de enviar.
  const handleReferenceFile = (file: File | undefined) => readImageFile(file, 1280, setReferenceImage);
  // Imagem pronta (foto própria, Canva...): reduzida para no máximo 1600 px antes de enviar.
  const handleReadyFile = (file: File | undefined) => readImageFile(file, 1600, setReadyImage);

  const readImageFile = async (file: File | undefined, maxSide: number, onDone: (dataUrl: string) => void) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showNotification("error", "Escolha um arquivo de imagem (JPG, PNG ou WebP).");
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Não foi possível ler a imagem."));
        img.src = url;
      });
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      onDone(canvas.toDataURL("image/jpeg", 0.85));
    } catch (err) {
      showNotification("error", err instanceof Error ? err.message : "Não foi possível ler a imagem.");
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const handleGenerateImage = async (useReady = false) => {
    setIsImageModalOpen(false);
    setNotification(null);
    setIsGeneratingImage(true);

    try {
      const scene = imageScene.trim();
      const payload = useReady && readyImage
        ? { uploadedImage: readyImage }
        : { ...(scene ? { scene } : {}), ...(referenceImage ? { referenceImage } : {}) };
      const res = await fetch(`/api/content/${content.id}/image`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Falha ao gerar imagem de destaque.");
      }

      // A rota gera a imagem na hora e devolve a URL nova.
      const result: { mediaAssetId?: string; publicUrl?: string } = data;
      const { mediaAssetId, publicUrl } = result;
      if (mediaAssetId && publicUrl) {
        setContent((prev) => ({
          ...prev,
          featured_image_id: mediaAssetId,
          featured_image: { ...(prev.featured_image ?? {}), id: mediaAssetId, public_url: publicUrl } as ContentItemWithRelations["featured_image"],
        }));
        router.refresh();
      } else {
        // Imagem já existente (job deduplicado): recarrega para ler o vínculo salvo.
        window.location.reload();
      }

      if (useReady) setReadyImage(null);
      showNotification("success", useReady ? "Imagem enviada e definida como destaque do artigo." : "Imagem de destaque gerada e vinculada ao artigo com sucesso!");
    } catch (err) {
      showNotification("error", err instanceof Error ? err.message : "Erro ao gerar imagem.");
    } finally {
      setIsGeneratingImage(false);
    }
  };

  // 4. Disparar Endpoint de Publicação no WordPress
  const handlePublish = async () => {
    if (!formData.body || formData.body.trim().length === 0) {
      showNotification("error", "O artigo precisa ter corpo de texto antes de ser publicado.");
      return;
    }

    if (!window.confirm("Publicar este artigo no WordPress agora?")) return;

    setNotification(null);
    setIsPublishing(true);

    try {
      await persistEditorChanges();
      const res = await fetch(`/api/content/${content.id}/publish`, {
        method: "POST",
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Falha ao publicar post no WordPress.");
      }

      setContent((prev) => ({
        ...prev,
        status: "published",
        published_at: data.publishResult?.publishedAt || new Date().toISOString(),
      }));
      setFormData((prev) => ({
        ...prev,
        status: "published",
      }));

      showNotification(
        "success",
        `Artigo publicado com sucesso no WordPress! ID: ${data.publishResult?.postId || ""}`
      );
      router.refresh();
    } catch (err) {
      showNotification("error", err instanceof Error ? err.message : "Erro ao publicar no WordPress.");
    } finally {
      setIsPublishing(false);
    }
  };

  // Salva o que está no editor antes de agendar ou publicar, para não publicar uma versão antiga.
  const persistEditorChanges = async () => {
    const result = await updateContentAction(content.id, null, {
      ...formData,
      status: content.status,
      tags: formData.tags ? formData.tags.split(",").map((t) => t.trim()).filter(Boolean) : [],
    });
    if (!result.success) throw new Error(result.error || "Falha ao salvar o artigo antes de continuar.");
  };

  // 4.1 Agendar publicação: o artigo entra no Calendário Editorial na data escolhida
  const handleSchedule = async () => {
    if (!scheduleInput) {
      showNotification("error", "Escolha a data e a hora da publicação.");
      return;
    }
    setNotification(null);
    setIsScheduling(true);
    try {
      await persistEditorChanges();
      const result = await scheduleContentAction(content.id, new Date(scheduleInput).toISOString());
      if (!result.success || !result.scheduledAt) throw new Error(result.error || "Falha ao agendar o artigo.");
      setScheduledAt(result.scheduledAt);
      setContent((prev) => ({ ...prev, status: "scheduled" }));
      setFormData((prev) => ({ ...prev, status: "scheduled" }));
      setScheduleInput("");
      showNotification("success", `Artigo agendado para ${new Date(result.scheduledAt).toLocaleString("pt-BR")}. Ele já aparece no Calendário Editorial.`);
      router.refresh();
    } catch (err) {
      showNotification("error", err instanceof Error ? err.message : "Erro ao agendar o artigo.");
    } finally {
      setIsScheduling(false);
    }
  };

  // Aprova o artigo sem data: ele entra na fila de aprovados sem data do planejamento do Calendário
  const handleApproveWithoutDate = async () => {
    setNotification(null);
    setIsScheduling(true);
    try {
      await persistEditorChanges();
      const result = await sendReviewedToCalendarAction([content.id]);
      if (!result.success) throw new Error(result.error || "Não foi possível aprovar o artigo.");
      if (!result.count) throw new Error("O artigo não pôde ser aprovado. Confira se ele tem texto.");
      setContent((prev) => ({ ...prev, status: "ready" }));
      setFormData((prev) => ({ ...prev, status: "ready" }));
      showNotification("success", "Artigo aprovado sem data. Ele aparece em Planejar calendário para ser programado.");
      router.refresh();
    } catch (err) {
      showNotification("error", err instanceof Error ? err.message : "Erro ao aprovar o artigo.");
    } finally {
      setIsScheduling(false);
    }
  };

  // 4.2 Aprovar na data que já está no Calendário (a pauta foi agendada antes do artigo existir)
  const handleApproveOnDate = async () => {
    if (!scheduledAt) return;
    setNotification(null);
    setIsScheduling(true);
    try {
      await persistEditorChanges();
      const result = await scheduleContentAction(content.id, scheduledAt);
      if (!result.success || !result.scheduledAt) throw new Error(result.error || "Falha ao aprovar o artigo.");
      setContent((prev) => ({ ...prev, status: "scheduled" }));
      setFormData((prev) => ({ ...prev, status: "scheduled" }));
      showNotification("success", `Aprovado. O artigo será publicado em ${new Date(result.scheduledAt).toLocaleString("pt-BR")}.`);
      router.refresh();
    } catch (err) {
      showNotification("error", err instanceof Error ? err.message : "Erro ao aprovar o artigo.");
    } finally {
      setIsScheduling(false);
    }
  };

  // 4.3 Atualizar antes de publicar: pesquisa de novo e reescreve, mantendo a imagem
  const handleRefreshContent = async () => {
    if (!window.confirm("Pesquisar de novo e reescrever o texto? A imagem continua a mesma, e o artigo volta para Revisão para você aprovar outra vez.")) return;
    setNotification(null);
    setIsRefreshing(true);
    try {
      const res = await fetch(`/api/content/${content.id}/refresh`, { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Falha ao atualizar o artigo.");
      setContent((prev) => ({ ...prev, status: "researching" }));
      setFormData((prev) => ({ ...prev, status: "researching" }));
      showNotification("success", "Atualização iniciada. O texto novo chega em alguns minutos e o artigo volta para Revisão.");
      router.refresh();
    } catch (err) {
      showNotification("error", err instanceof Error ? err.message : "Erro ao atualizar o artigo.");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleUnschedule = async () => {
    setNotification(null);
    setIsScheduling(true);
    try {
      const result = await unscheduleContentAction(content.id);
      if (!result.success) throw new Error(result.error || "Falha ao cancelar o agendamento.");
      setScheduledAt(null);
      setContent((prev) => ({ ...prev, status: "reviewing" }));
      setFormData((prev) => ({ ...prev, status: "reviewing" }));
      showNotification("success", "Agendamento cancelado. O artigo voltou para revisão e saiu do calendário.");
      router.refresh();
    } catch (err) {
      showNotification("error", err instanceof Error ? err.message : "Erro ao cancelar o agendamento.");
    } finally {
      setIsScheduling(false);
    }
  };

  // 5. Injetar / Atualizar Ofertas de Monetização (Backfill)
  const handleBackfillMonetization = async () => {
    if (!formData.body || formData.body.trim().length === 0) {
      showNotification("error", "O artigo precisa ter corpo de texto antes de receber ofertas.");
      return;
    }

    setNotification(null);
    setIsBackfilling(true);

    try {
      const res = await backfillMonetizationAction({
        articleId: content.id,
        forceUpdateExisting: true,
        syncWordPress: true,
      });

      if (!res.success || !res.data) {
        throw new Error(res.error || "Falha ao retroalimentar monetização do artigo.");
      }

      const info = res.data as {
        offersInjected?: string[];
        wordpressSynced?: boolean;
        wordpressPostId?: number;
      };
      const injectedMsg = info.offersInjected && info.offersInjected.length > 0
        ? `Ofertas injetadas: ${info.offersInjected.join(", ")}.`
        : "";
      const wpMsg = info.wordpressSynced
        ? `Sincronizado no WordPress (ID ${info.wordpressPostId}).`
        : "";

      showNotification(
        "success",
        `Monetização retroalimentada com sucesso! ${injectedMsg} ${wpMsg}`.trim()
      );
      router.refresh();
    } catch (err) {
      showNotification("error", err instanceof Error ? err.message : "Erro ao retroalimentar monetização.");
    } finally {
      setIsBackfilling(false);
    }
  };

  const isAnyActionRunning = isSaving || isGeneratingText || isGeneratingImage || isPublishing || isBackfilling || isScheduling || isRefreshing;
  const isPublished = content.status === "published";

  return (
    <div className="space-y-6">
      {/* Alerta de Notificação / Toast Inline */}
      {notification && (
        <div
          className={`flex items-start gap-3 rounded-lg border p-4 text-xs ${
            notification.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300"
              : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300"
          }`}
        >
          {notification.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
          )}
          <span className="font-medium">{notification.message}</span>
        </div>
      )}

      {/* PAINEL DE AÇÕES DO MAESTRO / ORQUESTRADOR */}
      <Card className="border-blue-200 bg-blue-50/40 dark:border-blue-900/50 dark:bg-blue-950/20 shadow-sm">
        <CardContent className="p-4 sm:p-5 flex flex-col gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Painel do Maestro de Conteúdo
              </h2>
              <StatusBadge status={content.status} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dispare sob demanda as etapas de produção de inteligência artificial e publicação remota.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 [&_button]:whitespace-nowrap">
            {/* 1. Gerar Artigo com IA */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsGenerateModalOpen(true)}
              disabled={isAnyActionRunning}
              className="bg-white hover:bg-slate-50 border-blue-200 text-blue-700 hover:text-blue-800 dark:bg-slate-900 dark:border-blue-900 dark:text-blue-300"
            >
              {isGeneratingText ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Gerando Artigo...
                </>
              ) : (
                <>
                  <Sparkles className="mr-1.5 h-3.5 w-3.5 text-purple-600" />
                  Gerar Artigo ({getLanguageConfig(content.language).flag} {getLanguageConfig(content.language).code})
                </>
              )}
            </Button>

            {/* 2. Gerar Imagem de Destaque */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsImageModalOpen(true)}
              disabled={isAnyActionRunning}
              className="bg-white hover:bg-slate-50 border-amber-200 text-amber-700 hover:text-amber-800 dark:bg-slate-900 dark:border-amber-900 dark:text-amber-300"
            >
              {isGeneratingImage ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Gerando Imagem...
                </>
              ) : (
                <>
                  <ImageIcon className="mr-1.5 h-3.5 w-3.5 text-amber-600" />
                  Gerar Imagem de Destaque
                </>
              )}
            </Button>

            {/* 3. Injetar / Atualizar Ofertas de Monetização */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleBackfillMonetization}
              disabled={isAnyActionRunning || !formData.body}
              className="bg-white hover:bg-slate-50 border-teal-200 text-teal-700 hover:text-teal-800 dark:bg-slate-900 dark:border-teal-900 dark:text-teal-300"
            >
              {isBackfilling ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Injetando Ofertas...
                </>
              ) : (
                <>
                  <Zap className="mr-1.5 h-3.5 w-3.5 text-teal-600" />
                  Injetar Ofertas
                </>
              )}
            </Button>

            {/* 3.1 Atualizar antes de publicar */}
            {!isPublished && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRefreshContent}
                disabled={isAnyActionRunning || !formData.body || content.status === "researching"}
                title="Pesquisa de novo e reescreve o texto com dados atuais. A imagem continua a mesma."
                className="bg-white hover:bg-slate-50 border-blue-200 text-blue-700 hover:text-blue-800 dark:bg-slate-900 dark:border-blue-900 dark:text-blue-300"
              >
                {isRefreshing ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                )}
                Atualizar antes de publicar
              </Button>
            )}

            {/* 4. Publicar no WordPress */}
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handlePublish}
              disabled={isAnyActionRunning || !formData.body}
              className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
            >
              {isPublishing ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Publicando no WP...
                </>
              ) : (
                <>
                  <Send className="mr-1.5 h-3.5 w-3.5" />
                  Publicar agora
                </>
              )}
            </Button>
          </div>

          {/* 5. Agendar publicação (entra no Calendário Editorial) */}
          {!isPublished && (
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              {scheduledAt && content.status === "scheduled" ? (
                <>
                  <span className="flex items-center gap-1.5 text-sm text-foreground">
                    <CalendarClock className="h-4 w-4 text-primary" />
                    Agendado para <strong>{new Date(scheduledAt).toLocaleString("pt-BR")}</strong>
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleUnschedule}
                    disabled={isAnyActionRunning}
                    className="sm:ml-auto"
                  >
                    <X className="mr-1.5 h-3.5 w-3.5" />
                    Cancelar agendamento
                  </Button>
                </>
              ) : scheduledAt && new Date(scheduledAt).getTime() > Date.now() && !showOtherDate ? (
                <>
                  <span className="flex items-center gap-1.5 text-sm text-foreground">
                    <CalendarClock className="h-4 w-4 text-amber-600" />
                    Data no calendário: <strong>{new Date(scheduledAt).toLocaleString("pt-BR")}</strong>
                    <span className="text-xs text-amber-700 dark:text-amber-400">(só publica se você aprovar)</span>
                  </span>
                  <div className="flex items-center gap-2 sm:ml-auto">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setShowOtherDate(true)} disabled={isAnyActionRunning}>
                      Outra data
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleApproveOnDate}
                      disabled={isAnyActionRunning || !formData.body || content.status === "researching"}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      {isScheduling ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />}
                      Aprovar para esta data
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  {scheduledAt && new Date(scheduledAt).getTime() <= Date.now() && (
                    <span className="flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 sm:basis-full">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      A data do calendário ({new Date(scheduledAt).toLocaleString("pt-BR")}) passou sem aprovação. Escolha uma nova data.
                    </span>
                  )}
                  <label htmlFor="schedule-at" className="text-sm font-medium text-foreground">
                    {content.status === "ready" ? "Escolher data e aprovar para" : "Aprovar e agendar para"}
                  </label>
                  <Input
                    id="schedule-at"
                    type="datetime-local"
                    value={scheduleInput}
                    onChange={(e) => setScheduleInput(e.target.value)}
                    disabled={isAnyActionRunning}
                    className="sm:w-56"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleSchedule}
                    disabled={isAnyActionRunning || !formData.body || !scheduleInput}
                  >
                    {isScheduling ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CalendarClock className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    Aprovar e agendar
                  </Button>
                  {(content.status === "reviewing" || content.status === "draft") && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleApproveWithoutDate}
                      disabled={isAnyActionRunning || !formData.body}
                    >
                      <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                      Aprovar sem data
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <form onSubmit={handleSave} className="space-y-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Coluna Principal: Editor de Conteúdo (2 colunas) */}
          <div className="lg:col-span-2 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Corpo do Artigo</CardTitle>
                <CardDescription>
                  Edite o conteúdo em texto estruturado / Markdown gerado pelo pipeline.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    Título Principal
                  </label>
                  <Input
                    name="title"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    required
                    disabled={isAnyActionRunning}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    Slug da URL
                  </label>
                  <Input
                    name="slug"
                    value={formData.slug}
                    onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
                    required
                    disabled={isAnyActionRunning}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    Resumo / Excerpt
                  </label>
                  <Textarea
                    name="excerpt"
                    value={formData.excerpt}
                    onChange={(e) => setFormData({ ...formData, excerpt: e.target.value })}
                    rows={2}
                    placeholder="Breve resumo introdutório do artigo..."
                    disabled={isAnyActionRunning}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      Corpo do Artigo (Markdown / HTML)
                    </label>
                    <span className="text-[11px] text-slate-400">
                      {formData.body ? `${formData.body.split(/\s+/).filter(Boolean).length} palavras` : "0 palavras"}
                    </span>
                  </div>
                  <Textarea
                    name="body"
                    value={formData.body}
                    onChange={(e) => setFormData({ ...formData, body: e.target.value })}
                    rows={16}
                    className="font-mono text-xs leading-relaxed"
                    placeholder="Clique no botão 'Gerar Artigo com IA' acima ou digite o texto aqui..."
                    disabled={isAnyActionRunning}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Metadados de SEO */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Otimização SEO (Search Engine Optimization)</CardTitle>
                    <CardDescription>
                      Metadados e taxonomia para indexação e sincronização com Yoast SEO & Rank Math no WordPress.
                    </CardDescription>
                  </div>
                  {formData.focus_keyword && (
                    <Badge variant="success" className="text-xs">
                      SEO Ativo
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Palavra-Chave Foco */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Search className="h-3.5 w-3.5 text-blue-500" />
                      Palavra-Chave Foco (Focus Keyword)
                    </label>
                    {(() => {
                      const words = formData.focus_keyword.trim()
                        ? formData.focus_keyword.trim().split(/\s+/).length
                        : 0;
                      if (words === 0) {
                        return <Badge variant="outline" className="text-[10px]">Não definida</Badge>;
                      }
                      if (words >= 3 && words <= 5) {
                        return <Badge variant="success" className="text-[10px]">{words} palavras (Ideal: 3-5)</Badge>;
                      }
                      return <Badge variant="warning" className="text-[10px]">{words} palavras</Badge>;
                    })()}
                  </div>
                  <Input
                    name="focus_keyword"
                    value={formData.focus_keyword}
                    onChange={(e) => setFormData({ ...formData, focus_keyword: e.target.value })}
                    placeholder="Ex: como declarar tesouro direto"
                    disabled={isAnyActionRunning}
                  />
                  <p className="text-[11px] text-slate-500">
                    Sincronizada diretamente com os campos <code className="font-mono text-[10px]">_yoast_wpseo_focuskw</code> e <code className="font-mono text-[10px]">rank_math_focus_keyword</code> no WordPress.
                  </p>
                </div>

                {/* Título SEO */}
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    Título SEO (Tag Title)
                  </label>
                  <Input
                    name="seo_title"
                    value={formData.seo_title}
                    onChange={(e) => setFormData({ ...formData, seo_title: e.target.value })}
                    placeholder="Título otimizado para SERPs..."
                    disabled={isAnyActionRunning}
                  />
                </div>

                {/* Meta Description com contador de caracteres */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      Meta Description
                    </label>
                    {(() => {
                      const len = formData.meta_description.length;
                      if (len === 0) {
                        return <Badge variant="outline" className="text-[10px]">0 / 160 caracteres</Badge>;
                      }
                      if (len >= 140 && len <= 160) {
                        return <Badge variant="success" className="text-[10px]">{len} / 160 caracteres (Ideal)</Badge>;
                      }
                      if (len > 160) {
                        return <Badge variant="warning" className="text-[10px]">{len} / 160 caracteres (Truncará no Google)</Badge>;
                      }
                      return <Badge variant="info" className="text-[10px]">{len} / 160 caracteres (Mín. 140)</Badge>;
                    })()}
                  </div>
                  <Textarea
                    name="meta_description"
                    value={formData.meta_description}
                    onChange={(e) => setFormData({ ...formData, meta_description: e.target.value })}
                    rows={2}
                    placeholder="Descrição persuasiva contendo a Focus Keyword (140-160 caracteres)..."
                    disabled={isAnyActionRunning}
                  />
                  <p className="text-[11px] text-slate-500">
                    Ideal entre 140 e 160 caracteres para exibição perfeita nos snippets de busca do Google e redes sociais.
                  </p>
                </div>

                {/* Tags do Artigo (WordPress Tags) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <TagIcon className="h-3.5 w-3.5 text-indigo-500" />
                      Tags do Artigo (WordPress)
                    </label>
                    {(() => {
                      const tagsList = formData.tags
                        .split(",")
                        .map((t) => t.trim())
                        .filter(Boolean);
                      return (
                        <Badge variant={tagsList.length >= 4 && tagsList.length <= 6 ? "success" : "info"} className="text-[10px]">
                          {tagsList.length} tags (Ideal: 4-6)
                        </Badge>
                      );
                    })()}
                  </div>
                  <Input
                    name="tags"
                    value={formData.tags}
                    onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
                    placeholder="Separe as tags por vírgula (ex: renda fixa, tesouro direto, tesouro selic, reserva de emergencia)"
                    disabled={isAnyActionRunning}
                  />
                  {formData.tags && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {formData.tags
                        .split(",")
                        .map((t) => t.trim())
                        .filter(Boolean)
                        .map((tag, idx) => (
                          <Badge key={idx} variant="info" className="text-[11px] font-normal">
                            #{tag}
                          </Badge>
                        ))}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500">
                    Tags são resolvidas ou criadas automaticamente no WordPress via <code className="font-mono text-[10px]">/wp-json/wp/v2/tags</code> no momento da publicação.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Coluna Lateral: Status, Mídia, Fontes e AI Runs (1 coluna) */}
          <div className="space-y-6">
            {/* Ciclo Editorial & Salvar Manual */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Ciclo Editorial</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-500">
                    Status Atual
                  </label>
                  <Select
                    name="status"
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                    disabled={isAnyActionRunning}
                  >
                    <option value="draft">Rascunho (Draft)</option>
                    <option value="researching">Em produção</option>
                    <option value="reviewing">Em Revisão</option>
                    <option value="ready">Pronto para Publicar</option>
                    <option value="scheduled">Agendado</option>
                    <option value="published">Publicado</option>
                    <option value="archived">Arquivado</option>
                  </Select>
                </div>

                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/40 text-xs space-y-1 text-slate-500">
                  <div>Criado em: {formatDate(content.created_at)}</div>
                  {content.published_at && (
                    <div className="text-emerald-600 font-medium">
                      Publicado em: {formatDate(content.published_at)}
                    </div>
                  )}
                </div>

                <Button type="submit" className="w-full" disabled={isAnyActionRunning}>
                  {isSaving ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Salvando Artigo...
                    </>
                  ) : (
                    "Salvar Alterações Manuais"
                  )}
                </Button>
              </CardContent>
            </Card>

            {/* Imagem de Destaque */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 text-amber-600" />
                  Imagem de Destaque
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {content.featured_image ? (
                  <div className="space-y-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={content.featured_image.public_url}
                      alt={content.featured_image.alt_text || "Imagem destacada"}
                      className="w-full h-36 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                    />
                    <p className="text-[11px] text-slate-500 line-clamp-2">
                      {content.featured_image.alt_text}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-400">
                    Nenhuma imagem associada. Clique em &quot;Gerar Imagem de Destaque&quot;.
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Histórico de IA (AI Runs) */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-purple-600" />
                  Histórico de IA (AI Runs)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {content.ai_runs && content.ai_runs.length > 0 ? (
                  content.ai_runs.map((run) => (
                    <div
                      key={run.id}
                      className="rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40 text-xs space-y-1"
                    >
                      <div className="flex justify-between font-medium text-slate-800 dark:text-slate-200">
                        <span>{run.agent}</span>
                        <span className="text-emerald-600">{run.model}</span>
                      </div>
                      <p className="text-slate-500 text-[11px]">{run.output_summary}</p>
                      <div className="flex justify-between text-[10px] text-slate-400 pt-1">
                        <span>Duração: {run.duration_ms}ms</span>
                        <span>Custo: ${Number(run.estimated_cost).toFixed(6)}</span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-400">Nenhuma execução de IA registrada.</p>
                )}
              </CardContent>
            </Card>

            {/* Fontes de Pesquisa */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-blue-600" />
                  Fontes Citadas
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {content.sources && content.sources.length > 0 ? (
                  content.sources.map((src) => (
                    <a
                      key={src.id}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs text-slate-700 hover:text-blue-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300"
                    >
                      <span className="truncate max-w-[200px]">{src.title}</span>
                      <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                    </a>
                  ))
                ) : (
                  <p className="text-xs text-slate-400">Nenhuma fonte cadastrada.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </form>

      {/* Modal de Confirmação de Idioma para Geração */}
      <Modal
        isOpen={isGenerateModalOpen}
        onClose={() => setIsGenerateModalOpen(false)}
        title="Confirmar Geração de Artigo com IA"
        description="Confirme o idioma e as diretrizes editoriais antes de iniciar a produção do artigo."
      >
        <div className="space-y-4">
          <div className="rounded-lg bg-slate-50 p-3.5 border border-slate-200 dark:bg-slate-800/40 dark:border-slate-700 text-xs space-y-1">
            <div className="text-slate-500 font-medium">Pauta / Título do Artigo:</div>
            <div className="text-slate-900 dark:text-slate-100 font-semibold text-sm">
              {content.title}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Idioma de Produção *
            </label>
            <Select
              value={selectedGenerationLanguage}
              onChange={(e) => setSelectedGenerationLanguage(e.target.value)}
              disabled={isGeneratingText}
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.flag} {lang.name} ({lang.code})
                </option>
              ))}
            </Select>
            <p className="text-[11px] text-slate-500">
              O vocabulário, estrutura gramatical, pesquisa factual e avisos legais serão rigorosamente adaptados para a região do idioma selecionado.
            </p>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsGenerateModalOpen(false)}
              disabled={isGeneratingText}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => {
                setIsGenerateModalOpen(false);
                handleGenerateText(selectedGenerationLanguage);
              }}
              disabled={isGeneratingText}
              className="gap-1.5"
            >
              <Sparkles className="h-4 w-4" />
              Confirmar e Gerar Artigo
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={isImageModalOpen}
        onClose={() => setIsImageModalOpen(false)}
        title="Gerar nova imagem de destaque"
        description="Descreva a cena, envie uma imagem de referência, ou deixe em branco para o sistema criar a partir do artigo."
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="image-scene" className="text-sm font-medium text-foreground">
              O que deve aparecer na imagem (opcional)
            </label>
            <Textarea
              id="image-scene"
              rows={3}
              maxLength={400}
              value={imageScene}
              onChange={(e) => setImageScene(e.target.value)}
              placeholder="Ex.: uma pessoa na bolsa de valores olhando os painéis de cotação"
            />
            <p className="text-[11px] text-muted-foreground">
              A sua frase substitui a cena sugerida pelo sistema. O estilo, a luz e as cores continuam variando a cada geração.
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="image-reference" className="text-sm font-medium text-foreground">
              Imagem de referência (opcional)
            </label>
            {referenceImage ? (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={referenceImage} alt="Referência" className="h-16 w-28 rounded border border-border object-cover" />
                <Button type="button" variant="ghost" size="sm" onClick={() => setReferenceImage(null)}>
                  <X className="mr-1 h-3.5 w-3.5" />
                  Remover
                </Button>
              </div>
            ) : (
              <input
                id="image-reference"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => handleReferenceFile(e.target.files?.[0])}
                className="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-background file:px-3 file:py-1.5 file:text-xs file:font-medium"
              />
            )}
            <p className="text-[11px] text-muted-foreground">
              O sistema cria uma imagem nova parecida com esta, com composição e clima semelhantes. Prefira imagens livres de direitos.
            </p>
          </div>
          <div className="space-y-1.5 rounded-md border border-border bg-muted/30 p-3">
            <label htmlFor="image-ready" className="text-sm font-medium text-foreground">
              Ou use uma imagem pronta
            </label>
            {readyImage ? (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={readyImage} alt="Imagem pronta" className="h-16 w-28 rounded border border-border object-cover" />
                <Button type="button" size="sm" onClick={() => handleGenerateImage(true)}>
                  Usar como destaque
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setReadyImage(null)}>
                  <X className="mr-1 h-3.5 w-3.5" />
                  Remover
                </Button>
              </div>
            ) : (
              <input
                id="image-ready"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => handleReadyFile(e.target.files?.[0])}
                className="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-background file:px-3 file:py-1.5 file:text-xs file:font-medium"
              />
            )}
            <p className="text-[11px] text-muted-foreground">
              A imagem vai direto para o artigo, sem passar pela IA (ex.: uma foto sua ou uma imagem criada no Canva).
            </p>
          </div>
          <div className="flex justify-end gap-2.5 pt-3 border-t border-border">
            <Button type="button" variant="outline" onClick={() => setIsImageModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" onClick={() => handleGenerateImage()} className="gap-1.5">
              <ImageIcon className="h-4 w-4" />
              {referenceImage ? "Gerar a partir da referência" : imageScene.trim() ? "Gerar com a minha frase" : "Gerar automaticamente"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
