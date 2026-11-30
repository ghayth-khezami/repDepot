{{/* Common names, labels and hosts. */}}

{{- define "bd.fullname" -}}{{ .Release.Name }}{{- end -}}

{{- define "bd.labels" -}}
app.kubernetes.io/part-of: bebedepot
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/instance: {{ .Release.Name }}
helm.sh/chart: {{ .Chart.Name }}-{{ .Chart.Version }}
{{- end -}}

{{/* Selector labels for one component: include "bd.selector" (dict "ctx" . "component" "api") */}}
{{- define "bd.selector" -}}
app.kubernetes.io/name: {{ .component }}
app.kubernetes.io/instance: {{ .ctx.Release.Name }}
{{- end -}}

{{- define "bd.host.shop" -}}{{ .Values.hosts.shop | default (printf "shop.%s" .Values.domain) }}{{- end -}}
{{- define "bd.host.admin" -}}{{ .Values.hosts.admin | default (printf "admin.%s" .Values.domain) }}{{- end -}}
{{- define "bd.host.api" -}}{{ .Values.hosts.api | default (printf "api.%s" .Values.domain) }}{{- end -}}

{{- define "bd.scheme" -}}{{ if .Values.tls.enabled }}https{{ else }}http{{ end }}{{- end -}}
{{- define "bd.url.shop" -}}{{ include "bd.scheme" . }}://{{ include "bd.host.shop" . }}{{- end -}}
{{- define "bd.url.admin" -}}{{ include "bd.scheme" . }}://{{ include "bd.host.admin" . }}{{- end -}}
{{- define "bd.url.api" -}}{{ include "bd.scheme" . }}://{{ include "bd.host.api" . }}{{- end -}}

{{- define "bd.image" -}}{{ .repository }}:{{ .tag }}{{- end -}}

{{- define "bd.postgresHost" -}}{{ include "bd.fullname" . }}-postgres{{- end -}}
