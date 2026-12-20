export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      active_timers: {
        Row: {
          created_at: string
          description: string | null
          id: string
          note: string | null
          organization_id: string
          organization_membership_id: string
          project_id: string | null
          started_at: string
          task_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          note?: string | null
          organization_id: string
          organization_membership_id: string
          project_id?: string | null
          started_at?: string
          task_id?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          note?: string | null
          organization_id?: string
          organization_membership_id?: string
          project_id?: string | null
          started_at?: string
          task_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "active_timers_organization_membership_id_fkey"
            columns: ["organization_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "active_timers_project_id_workspace_id_fkey"
            columns: ["project_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "active_timers_task_id_workspace_id_fkey"
            columns: ["task_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "active_timers_workspace_id_organization_id_fkey"
            columns: ["workspace_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      app_user_connections: {
        Row: {
          account_email: string | null
          connection_key_ciphertext: string
          connector_id: string
          created_at: string
          id: string
          reconnect_required: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_email?: string | null
          connection_key_ciphertext: string
          connector_id: string
          created_at?: string
          id?: string
          reconnect_required?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          account_email?: string | null
          connection_key_ciphertext?: string
          connector_id?: string
          created_at?: string
          id?: string
          reconnect_required?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string | null
          actor_membership_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          metadata: Json | null
          new_values: Json | null
          old_values: Json | null
          organization_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          actor_membership_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          metadata?: Json | null
          new_values?: Json | null
          old_values?: Json | null
          organization_id: string
          workspace_id?: string | null
        }
        Update: {
          action?: string | null
          actor_membership_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          metadata?: Json | null
          new_values?: Json | null
          old_values?: Json | null
          organization_id?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_membership_id_fkey"
            columns: ["actor_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      card_assignment_rules: {
        Row: {
          allocations: NonNullable<Json>
          category_id: string
          count_as_cost: boolean
          created_at: string
          id: string
          match_type: string
          organization_id: string
          pattern: string
          priority: number
          times_used: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          allocations: NonNullable<Json>
          category_id: string
          count_as_cost?: boolean
          created_at?: string
          id?: string
          match_type: string
          organization_id: string
          pattern: string
          priority?: number
          times_used?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          allocations?: NonNullable<Json>
          category_id?: string
          count_as_cost?: boolean
          created_at?: string
          id?: string
          match_type?: string
          organization_id?: string
          pattern?: string
          priority?: number
          times_used?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "card_assignment_rules_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "card_assignment_rules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "card_assignment_rules_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      card_statement_imports: {
        Row: {
          column_mapping: NonNullable<Json>
          created_at: string
          created_by: string | null
          duplicate_count: number
          file_name: string
          id: string
          inserted_count: number
          organization_id: string
          row_count: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          column_mapping?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          duplicate_count?: number
          file_name?: string
          id?: string
          inserted_count?: number
          organization_id: string
          row_count?: number
          workspace_id: string
        }
        Update: {
          column_mapping?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          duplicate_count?: number
          file_name?: string
          id?: string
          inserted_count?: number
          organization_id?: string
          row_count?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "card_statement_imports_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "card_statement_imports_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      card_statement_transactions: {
        Row: {
          amount: number
          assigned_at: string | null
          created_at: string
          currency: string | null
          dedupe_hash: string
          description: string
          expense_ids: string[]
          id: string
          import_id: string
          organization_id: string
          status: string
          txn_date: string
          updated_at: string
          vendor: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          assigned_at?: string | null
          created_at?: string
          currency?: string | null
          dedupe_hash: string
          description: string
          expense_ids?: string[]
          id?: string
          import_id: string
          organization_id: string
          status?: string
          txn_date: string
          updated_at?: string
          vendor?: string | null
          workspace_id: string
        }
        Update: {
          amount?: number
          assigned_at?: string | null
          created_at?: string
          currency?: string | null
          dedupe_hash?: string
          description?: string
          expense_ids?: string[]
          id?: string
          import_id?: string
          organization_id?: string
          status?: string
          txn_date?: string
          updated_at?: string
          vendor?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "card_statement_transactions_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "card_statement_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "card_statement_transactions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "card_statement_transactions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      client_email_watch: {
        Row: {
          last_checked_at: string | null
          last_error: string | null
          project_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          last_checked_at?: string | null
          last_error?: string | null
          project_id: string
          updated_at?: string
        }
        Update: {
          last_checked_at?: string | null
          last_error?: string | null
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_email_watch_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      client_requirement_sources: {
        Row: {
          created_at: string
          excerpt: string | null
          from_email: string
          gmail_message_id: string
          gmail_thread_id: string | null
          id: string
          project_id: string
          received_at: string
          subject: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          excerpt?: string | null
          from_email: string
          gmail_message_id: string
          gmail_thread_id?: string | null
          id?: string
          project_id: string
          received_at: string
          subject?: string | null
        }
        Update: {
          created_at?: string
          excerpt?: string | null
          from_email?: string
          gmail_message_id?: string
          gmail_thread_id?: string | null
          id?: string
          project_id?: string
          received_at?: string
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_requirement_sources_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      client_requirements: {
        Row: {
          created_at: string
          group_key: string
          id: string
          kind: string
          needs_sorting: boolean
          project_id: string
          quote: string
          reviewed_at: string | null
          reviewed_by: string | null
          source_id: string
          status: string
          summary: string
          task_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_key?: string
          id?: string
          kind: string
          needs_sorting?: boolean
          project_id: string
          quote?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_id: string
          status?: string
          summary?: string
          task_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          group_key?: string
          id?: string
          kind?: string
          needs_sorting?: boolean
          project_id?: string
          quote?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_id?: string
          status?: string
          summary?: string
          task_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_requirements_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_requirements_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "client_requirement_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_requirements_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      client_status_email_settings: {
        Row: {
          cadence: string
          created_at: string
          last_ai_check_at: string | null
          project_id: string
          updated_at: string
          weekdays: number[]
        }
        ComputedFields: never
        Insert: {
          cadence?: string
          created_at?: string
          last_ai_check_at?: string | null
          project_id: string
          updated_at?: string
          weekdays?: number[]
        }
        Update: {
          cadence?: string
          created_at?: string
          last_ai_check_at?: string | null
          project_id?: string
          updated_at?: string
          weekdays?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "client_status_email_settings_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      client_status_emails: {
        Row: {
          body_text: string
          created_at: string
          generated_by: string | null
          gmail_message_id: string | null
          id: string
          period_end: string | null
          period_start: string | null
          project_id: string
          reason: string | null
          recipients: string[]
          sent_at: string | null
          sent_by: string | null
          source_task_ids: string[]
          source_update_ids: string[]
          status: string
          subject: string
          trigger: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body_text?: string
          created_at?: string
          generated_by?: string | null
          gmail_message_id?: string | null
          id?: string
          period_end?: string | null
          period_start?: string | null
          project_id: string
          reason?: string | null
          recipients?: string[]
          sent_at?: string | null
          sent_by?: string | null
          source_task_ids?: string[]
          source_update_ids?: string[]
          status?: string
          subject?: string
          trigger?: string
          updated_at?: string
        }
        Update: {
          body_text?: string
          created_at?: string
          generated_by?: string | null
          gmail_message_id?: string | null
          id?: string
          period_end?: string | null
          period_start?: string | null
          project_id?: string
          reason?: string | null
          recipients?: string[]
          sent_at?: string | null
          sent_by?: string | null
          source_task_ids?: string[]
          source_update_ids?: string[]
          status?: string
          subject?: string
          trigger?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_status_emails_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          address: string | null
          company_name: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          email: string | null
          id: string
          mimas_id: string | null
          name: string
          notes: string | null
          organization_id: string
          phone: string | null
          status: Database["public"]["Enums"]["client_status"]
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          company_name?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          email?: string | null
          id?: string
          mimas_id?: string | null
          name: string
          notes?: string | null
          organization_id: string
          phone?: string | null
          status?: Database["public"]["Enums"]["client_status"]
          updated_at?: string
          workspace_id: string
        }
        Update: {
          address?: string | null
          company_name?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          email?: string | null
          id?: string
          mimas_id?: string | null
          name?: string
          notes?: string | null
          organization_id?: string
          phone?: string | null
          status?: Database["public"]["Enums"]["client_status"]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "clients_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_workspace_id_organization_id_fkey"
            columns: ["workspace_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      expense_categories: {
        Row: {
          created_at: string
          id: string
          name: string
          organization_id: string
          unit_label: string | null
          unit_rate: number | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          organization_id: string
          unit_label?: string | null
          unit_rate?: number | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          unit_label?: string | null
          unit_rate?: number | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_categories_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_categories_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          billable: boolean
          category_id: string
          client_id: string | null
          count_as_cost: boolean
          created_at: string
          created_by_membership_id: string | null
          description: string
          expense_date: string
          id: string
          invoice_id: string | null
          name: string
          organization_id: string
          organization_membership_id: string | null
          project_id: string | null
          quantity: number | null
          receipt_name: string | null
          split_group_id: string | null
          split_percent: number | null
          unit_rate: number | null
          updated_at: string
          vendor: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          billable?: boolean
          category_id: string
          client_id?: string | null
          count_as_cost?: boolean
          created_at?: string
          created_by_membership_id?: string | null
          description?: string
          expense_date: string
          id?: string
          invoice_id?: string | null
          name?: string
          organization_id: string
          organization_membership_id?: string | null
          project_id?: string | null
          quantity?: number | null
          receipt_name?: string | null
          split_group_id?: string | null
          split_percent?: number | null
          unit_rate?: number | null
          updated_at?: string
          vendor?: string | null
          workspace_id: string
        }
        Update: {
          amount?: number
          billable?: boolean
          category_id?: string
          client_id?: string | null
          count_as_cost?: boolean
          created_at?: string
          created_by_membership_id?: string | null
          description?: string
          expense_date?: string
          id?: string
          invoice_id?: string | null
          name?: string
          organization_id?: string
          organization_membership_id?: string | null
          project_id?: string | null
          quantity?: number | null
          receipt_name?: string | null
          split_group_id?: string | null
          split_percent?: number | null
          unit_rate?: number | null
          updated_at?: string
          vendor?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_created_by_membership_id_fkey"
            columns: ["created_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_organization_membership_id_fkey"
            columns: ["organization_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      external_entity_mappings: {
        Row: {
          created_at: string
          entity_type: string
          external_id: string
          external_parent_id: string | null
          external_url: string | null
          id: string
          integration_connection_id: string
          internal_entity_id: string
          last_synced_at: string | null
          organization_id: string
          sync_hash: string | null
          sync_metadata: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_type: string
          external_id: string
          external_parent_id?: string | null
          external_url?: string | null
          id?: string
          integration_connection_id: string
          internal_entity_id: string
          last_synced_at?: string | null
          organization_id: string
          sync_hash?: string | null
          sync_metadata?: Json | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          entity_type?: string
          external_id?: string
          external_parent_id?: string | null
          external_url?: string | null
          id?: string
          integration_connection_id?: string
          internal_entity_id?: string
          last_synced_at?: string | null
          organization_id?: string
          sync_hash?: string | null
          sync_metadata?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "external_entity_mappings_integration_connection_id_fkey"
            columns: ["integration_connection_id"]
            isOneToOne: false
            referencedRelation: "integration_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "external_entity_mappings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      integration_connections: {
        Row: {
          config: NonNullable<Json>
          connected_at: string | null
          connected_by_membership_id: string | null
          created_at: string
          deleted_at: string | null
          external_workspace_id: string | null
          external_workspace_name: string | null
          id: string
          last_synced_at: string | null
          metadata: Json | null
          organization_id: string
          provider: string
          status: Database["public"]["Enums"]["integration_status"]
          updated_at: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          connected_at?: string | null
          connected_by_membership_id?: string | null
          created_at?: string
          deleted_at?: string | null
          external_workspace_id?: string | null
          external_workspace_name?: string | null
          id?: string
          last_synced_at?: string | null
          metadata?: Json | null
          organization_id: string
          provider: string
          status?: Database["public"]["Enums"]["integration_status"]
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          config?: NonNullable<Json>
          connected_at?: string | null
          connected_by_membership_id?: string | null
          created_at?: string
          deleted_at?: string | null
          external_workspace_id?: string | null
          external_workspace_name?: string | null
          id?: string
          last_synced_at?: string | null
          metadata?: Json | null
          organization_id?: string
          provider?: string
          status?: Database["public"]["Enums"]["integration_status"]
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "integration_connections_connected_by_membership_id_fkey"
            columns: ["connected_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integration_connections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integration_connections_workspace_id_organization_id_fkey"
            columns: ["workspace_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      integration_inbound_log: {
        Row: {
          created_at: string
          endpoint: string
          error_code: string | null
          external_id: string | null
          id: string
          key_id: string | null
          organization_id: string | null
          status_code: number
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          endpoint?: string
          error_code?: string | null
          external_id?: string | null
          id?: string
          key_id?: string | null
          organization_id?: string | null
          status_code: number
          workspace_id?: string | null
        }
        Update: {
          created_at?: string
          endpoint?: string
          error_code?: string | null
          external_id?: string | null
          id?: string
          key_id?: string | null
          organization_id?: string | null
          status_code?: number
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "integration_inbound_log_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: false
            referencedRelation: "workspace_api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integration_inbound_log_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integration_inbound_log_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      integration_requests: {
        Row: {
          created_at: string
          id: string
          integration_name: string
          note: string | null
          requester_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          integration_name: string
          note?: string | null
          requester_id?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          integration_name?: string
          note?: string | null
          requester_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "integration_requests_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_items: {
        Row: {
          created_at: string
          description: string
          id: string
          invoice_id: string
          kind: string
          quantity: number
          rate: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          id?: string
          invoice_id: string
          kind?: string
          quantity?: number
          rate?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          invoice_id?: string
          kind?: string
          quantity?: number
          rate?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          invoice_id: string
          note: string
          payment_date: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          invoice_id: string
          note?: string
          payment_date: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          invoice_id?: string
          note?: string
          payment_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_projects: {
        Row: {
          created_at: string
          invoice_id: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          invoice_id: string
          project_id: string
        }
        Update: {
          created_at?: string
          invoice_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_projects_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_projects_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          client_id: string
          created_at: string
          created_by_membership_id: string | null
          currency: string
          discount_rate: number
          due_date: string
          id: string
          invoice_number: string
          issue_date: string
          notes: string
          organization_id: string
          period_end: string | null
          period_start: string | null
          reference: string
          status: string
          tax_rate: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by_membership_id?: string | null
          currency: string
          discount_rate?: number
          due_date: string
          id?: string
          invoice_number: string
          issue_date: string
          notes?: string
          organization_id: string
          period_end?: string | null
          period_start?: string | null
          reference?: string
          status?: string
          tax_rate?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by_membership_id?: string | null
          currency?: string
          discount_rate?: number
          due_date?: string
          id?: string
          invoice_number?: string
          issue_date?: string
          notes?: string
          organization_id?: string
          period_end?: string | null
          period_start?: string | null
          reference?: string
          status?: string
          tax_rate?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_created_by_membership_id_fkey"
            columns: ["created_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      member_rates: {
        Row: {
          created_at: string
          created_by: string | null
          currency: string
          effective_from: string
          effective_to: string | null
          id: string
          membership_id: string
          monthly_rate: number
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          currency: string
          effective_from: string
          effective_to?: string | null
          id?: string
          membership_id: string
          monthly_rate: number
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          membership_id?: string
          monthly_rate?: number
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_rates_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_rates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      member_work_settings: {
        Row: {
          billable_rate: number | null
          cost_rate: number | null
          created_at: string
          id: string
          organization_membership_id: string
          timezone: string | null
          updated_at: string
          weekly_capacity_minutes: number
        }
        ComputedFields: never
        Insert: {
          billable_rate?: number | null
          cost_rate?: number | null
          created_at?: string
          id?: string
          organization_membership_id: string
          timezone?: string | null
          updated_at?: string
          weekly_capacity_minutes?: number
        }
        Update: {
          billable_rate?: number | null
          cost_rate?: number | null
          created_at?: string
          id?: string
          organization_membership_id?: string
          timezone?: string | null
          updated_at?: string
          weekly_capacity_minutes?: number
        }
        Relationships: [
          {
            foreignKeyName: "member_work_settings_organization_membership_id_fkey"
            columns: ["organization_membership_id"]
            isOneToOne: true
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_invitation_teams: {
        Row: {
          created_at: string
          id: string
          invitation_id: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          invitation_id: string
          team_id: string
        }
        Update: {
          created_at?: string
          id?: string
          invitation_id?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_invitation_teams_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "organization_invitations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_invitation_teams_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_invitation_workspaces: {
        Row: {
          created_at: string
          id: string
          invitation_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          invitation_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          invitation_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_invitation_workspaces_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "organization_invitations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_invitation_workspaces_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          employment_type: Database["public"]["Enums"]["employment_type"]
          expires_at: string | null
          id: string
          invited_by_membership_id: string | null
          job_title: string | null
          organization_id: string
          role: Database["public"]["Enums"]["org_role"]
          status: Database["public"]["Enums"]["invitation_status"]
          token_hash: string | null
          updated_at: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          employment_type?: Database["public"]["Enums"]["employment_type"]
          expires_at?: string | null
          id?: string
          invited_by_membership_id?: string | null
          job_title?: string | null
          organization_id: string
          role?: Database["public"]["Enums"]["org_role"]
          status?: Database["public"]["Enums"]["invitation_status"]
          token_hash?: string | null
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          employment_type?: Database["public"]["Enums"]["employment_type"]
          expires_at?: string | null
          id?: string
          invited_by_membership_id?: string | null
          job_title?: string | null
          organization_id?: string
          role?: Database["public"]["Enums"]["org_role"]
          status?: Database["public"]["Enums"]["invitation_status"]
          token_hash?: string | null
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_invitations_invited_by_membership_id_fkey"
            columns: ["invited_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_invitations_workspace_id_organization_id_fkey"
            columns: ["workspace_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      organization_memberships: {
        Row: {
          created_at: string
          employment_type: Database["public"]["Enums"]["employment_type"]
          id: string
          job_title: string | null
          joined_at: string | null
          organization_id: string
          role: Database["public"]["Enums"]["org_role"]
          status: Database["public"]["Enums"]["membership_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employment_type?: Database["public"]["Enums"]["employment_type"]
          id?: string
          job_title?: string | null
          joined_at?: string | null
          organization_id: string
          role?: Database["public"]["Enums"]["org_role"]
          status?: Database["public"]["Enums"]["membership_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          employment_type?: Database["public"]["Enums"]["employment_type"]
          id?: string
          job_title?: string | null
          joined_at?: string | null
          organization_id?: string
          role?: Database["public"]["Enums"]["org_role"]
          status?: Database["public"]["Enums"]["membership_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_memberships_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_settings: {
        Row: {
          allow_manual_time: boolean
          allow_member_project_creation: boolean
          allow_member_time_editing: boolean
          allow_tracking_without_task: boolean
          created_at: string
          default_weekly_capacity_minutes: number
          id: string
          organization_id: string
          require_timesheet_approval: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allow_manual_time?: boolean
          allow_member_project_creation?: boolean
          allow_member_time_editing?: boolean
          allow_tracking_without_task?: boolean
          created_at?: string
          default_weekly_capacity_minutes?: number
          id?: string
          organization_id: string
          require_timesheet_approval?: boolean
          updated_at?: string
        }
        Update: {
          allow_manual_time?: boolean
          allow_member_project_creation?: boolean
          allow_member_time_editing?: boolean
          allow_tracking_without_task?: boolean
          created_at?: string
          default_weekly_capacity_minutes?: number
          id?: string
          organization_id?: string
          require_timesheet_approval?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_subscriptions: {
        Row: {
          billing_type: Database["public"]["Enums"]["billing_type"]
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          id: string
          last_payment_at: string | null
          last_payment_status: string | null
          organization_id: string
          plan_key: string | null
          provider: string | null
          provider_customer_id: string | null
          provider_subscription_id: string | null
          seat_quantity: number | null
          status: string | null
          trial_ends_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          billing_type?: Database["public"]["Enums"]["billing_type"]
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          last_payment_at?: string | null
          last_payment_status?: string | null
          organization_id: string
          plan_key?: string | null
          provider?: string | null
          provider_customer_id?: string | null
          provider_subscription_id?: string | null
          seat_quantity?: number | null
          status?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          billing_type?: Database["public"]["Enums"]["billing_type"]
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          last_payment_at?: string | null
          last_payment_status?: string | null
          organization_id?: string
          plan_key?: string | null
          provider?: string | null
          provider_customer_id?: string | null
          provider_subscription_id?: string | null
          seat_quantity?: number | null
          status?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_subscriptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          created_by: string | null
          default_currency: string
          default_timezone: string
          deleted_at: string | null
          id: string
          logo_url: string | null
          name: string
          slug: string | null
          status: Database["public"]["Enums"]["org_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          default_currency?: string
          default_timezone?: string
          deleted_at?: string | null
          id?: string
          logo_url?: string | null
          name: string
          slug?: string | null
          status?: Database["public"]["Enums"]["org_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          default_currency?: string
          default_timezone?: string
          deleted_at?: string | null
          id?: string
          logo_url?: string | null
          name?: string
          slug?: string | null
          status?: Database["public"]["Enums"]["org_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organizations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      planner_assignments: {
        Row: {
          created_at: string
          created_by_membership_id: string | null
          end_date: string
          hours_per_day: number
          id: string
          kind: string
          note: string
          organization_id: string
          organization_membership_id: string
          project_id: string | null
          start_date: string
          task_id: string | null
          time_off_type_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_membership_id?: string | null
          end_date: string
          hours_per_day?: number
          id?: string
          kind?: string
          note?: string
          organization_id: string
          organization_membership_id: string
          project_id?: string | null
          start_date: string
          task_id?: string | null
          time_off_type_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by_membership_id?: string | null
          end_date?: string
          hours_per_day?: number
          id?: string
          kind?: string
          note?: string
          organization_id?: string
          organization_membership_id?: string
          project_id?: string | null
          start_date?: string
          task_id?: string | null
          time_off_type_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planner_assignments_created_by_membership_id_fkey"
            columns: ["created_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planner_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planner_assignments_organization_membership_id_fkey"
            columns: ["organization_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planner_assignments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planner_assignments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planner_assignments_time_off_type_id_fkey"
            columns: ["time_off_type_id"]
            isOneToOne: false
            referencedRelation: "time_off_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planner_assignments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_admin_invites: {
        Row: {
          created_at: string
          email: string
          id: string
          role: Database["public"]["Enums"]["platform_admin_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          role?: Database["public"]["Enums"]["platform_admin_role"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          role?: Database["public"]["Enums"]["platform_admin_role"]
          updated_at?: string
        }
        Relationships: []
      }
      platform_admins: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["platform_admin_role"]
          status: Database["public"]["Enums"]["platform_admin_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["platform_admin_role"]
          status?: Database["public"]["Enums"]["platform_admin_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["platform_admin_role"]
          status?: Database["public"]["Enums"]["platform_admin_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          email: string | null
          full_name: string
          id: string
          locale: string | null
          timezone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          full_name?: string
          id: string
          locale?: string | null
          timezone?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          full_name?: string
          id?: string
          locale?: string | null
          timezone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      project_client_emails: {
        Row: {
          created_at: string
          created_by: string | null
          email: string
          id: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          email: string
          id?: string
          project_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string
          id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_client_emails_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_favorites: {
        Row: {
          created_at: string
          id: string
          organization_membership_id: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_membership_id: string
          project_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_membership_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_favorites_organization_membership_id_fkey"
            columns: ["organization_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_favorites_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_health_overrides: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          project_id: string
          reason: string
          set_by_membership_id: string | null
          status: Database["public"]["Enums"]["project_health"]
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          project_id: string
          reason: string
          set_by_membership_id?: string | null
          status: Database["public"]["Enums"]["project_health"]
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          project_id?: string
          reason?: string
          set_by_membership_id?: string | null
          status?: Database["public"]["Enums"]["project_health"]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_health_overrides_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_health_overrides_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_health_overrides_set_by_membership_id_fkey"
            columns: ["set_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_health_overrides_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      project_members: {
        Row: {
          billable_rate: number | null
          created_at: string
          id: string
          organization_membership_id: string
          project_id: string
          project_role: Database["public"]["Enums"]["project_member_role"]
        }
        ComputedFields: never
        Insert: {
          billable_rate?: number | null
          created_at?: string
          id?: string
          organization_membership_id: string
          project_id: string
          project_role?: Database["public"]["Enums"]["project_member_role"]
        }
        Update: {
          billable_rate?: number | null
          created_at?: string
          id?: string
          organization_membership_id?: string
          project_id?: string
          project_role?: Database["public"]["Enums"]["project_member_role"]
        }
        Relationships: [
          {
            foreignKeyName: "project_members_organization_membership_id_fkey"
            columns: ["organization_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_sections: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          organization_id: string
          position: number
          project_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          name: string
          organization_id: string
          position?: number
          project_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          organization_id?: string
          position?: number
          project_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_sections_project_id_workspace_id_fkey"
            columns: ["project_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "project_sections_workspace_id_organization_id_fkey"
            columns: ["workspace_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      project_sync_settings: {
        Row: {
          created_at: string
          enabled: boolean
          enabled_by_membership_id: string | null
          organization_id: string
          project_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          enabled_by_membership_id?: string | null
          organization_id: string
          project_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          enabled_by_membership_id?: string | null
          organization_id?: string
          project_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_sync_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_sync_settings_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_sync_settings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      project_templates: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          description: string | null
          id: string
          is_system: boolean
          name: string
          organization_id: string | null
          structure: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          id?: string
          is_system?: boolean
          name: string
          organization_id?: string | null
          structure?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          id?: string
          is_system?: boolean
          name?: string
          organization_id?: string | null
          structure?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_templates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      project_update_inbox: {
        Row: {
          author_name: string
          body: string
          created_at: string
          external_id: string
          id: string
          occurred_at: string
          organization_id: string
          raw: NonNullable<Json>
          reason: string
          resolved_at: string | null
          resolved_by_membership_id: string | null
          source_system: string | null
          status: string
          tag: string | null
          update_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          author_name: string
          body: string
          created_at?: string
          external_id: string
          id?: string
          occurred_at: string
          organization_id: string
          raw: NonNullable<Json>
          reason: string
          resolved_at?: string | null
          resolved_by_membership_id?: string | null
          source_system?: string | null
          status?: string
          tag?: string | null
          update_id?: string | null
          workspace_id: string
        }
        Update: {
          author_name?: string
          body?: string
          created_at?: string
          external_id?: string
          id?: string
          occurred_at?: string
          organization_id?: string
          raw?: NonNullable<Json>
          reason?: string
          resolved_at?: string | null
          resolved_by_membership_id?: string | null
          source_system?: string | null
          status?: string
          tag?: string | null
          update_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_update_inbox_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_update_inbox_resolved_by_membership_id_fkey"
            columns: ["resolved_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_update_inbox_update_id_fkey"
            columns: ["update_id"]
            isOneToOne: false
            referencedRelation: "project_updates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_update_inbox_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      project_updates: {
        Row: {
          author_membership_id: string | null
          author_name: string | null
          body: string
          created_at: string
          external_id: string | null
          extra: Json | null
          id: string
          occurred_at: string
          organization_id: string
          project_id: string
          source: string
          source_system: string | null
          tag: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          author_membership_id?: string | null
          author_name?: string | null
          body: string
          created_at?: string
          external_id?: string | null
          extra?: Json | null
          id?: string
          occurred_at?: string
          organization_id: string
          project_id: string
          source?: string
          source_system?: string | null
          tag?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          author_membership_id?: string | null
          author_name?: string | null
          body?: string
          created_at?: string
          external_id?: string | null
          extra?: Json | null
          id?: string
          occurred_at?: string
          organization_id?: string
          project_id?: string
          source?: string
          source_system?: string | null
          tag?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_updates_author_membership_id_fkey"
            columns: ["author_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_updates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_updates_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_updates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          billing_method: Database["public"]["Enums"]["billing_method"]
          budget_includes_expenses: boolean
          budget_limit: number | null
          budget_prevent_tracking: boolean
          budget_reset: Database["public"]["Enums"]["budget_reset"]
          budget_thresholds: number[]
          budget_type: Database["public"]["Enums"]["budget_type"]
          budget_visible_to_members: boolean
          client_id: string | null
          color: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          description: string | null
          due_date: string | null
          estimated_minutes: number | null
          external_id: string | null
          external_url: string | null
          fixed_fee: number | null
          github_owner: string | null
          github_repo: string | null
          github_url: string | null
          icon: string | null
          id: string
          integration_connection_id: string | null
          lead_membership_id: string | null
          mimas_id: string | null
          name: string
          organization_id: string
          project_owner_membership_id: string | null
          project_rate: number | null
          project_type: Database["public"]["Enums"]["project_type"]
          source_type: Database["public"]["Enums"]["source_type"]
          start_date: string | null
          status: Database["public"]["Enums"]["project_status"]
          team_id: string | null
          updated_at: string
          visibility: Database["public"]["Enums"]["project_visibility"]
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          billing_method?: Database["public"]["Enums"]["billing_method"]
          budget_includes_expenses?: boolean
          budget_limit?: number | null
          budget_prevent_tracking?: boolean
          budget_reset?: Database["public"]["Enums"]["budget_reset"]
          budget_thresholds?: number[]
          budget_type?: Database["public"]["Enums"]["budget_type"]
          budget_visible_to_members?: boolean
          client_id?: string | null
          color?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          due_date?: string | null
          estimated_minutes?: number | null
          external_id?: string | null
          external_url?: string | null
          fixed_fee?: number | null
          github_owner?: string | null
          github_repo?: string | null
          github_url?: string | null
          icon?: string | null
          id?: string
          integration_connection_id?: string | null
          lead_membership_id?: string | null
          mimas_id?: string | null
          name: string
          organization_id: string
          project_owner_membership_id?: string | null
          project_rate?: number | null
          project_type?: Database["public"]["Enums"]["project_type"]
          source_type?: Database["public"]["Enums"]["source_type"]
          start_date?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          team_id?: string | null
          updated_at?: string
          visibility?: Database["public"]["Enums"]["project_visibility"]
          workspace_id: string
        }
        Update: {
          billing_method?: Database["public"]["Enums"]["billing_method"]
          budget_includes_expenses?: boolean
          budget_limit?: number | null
          budget_prevent_tracking?: boolean
          budget_reset?: Database["public"]["Enums"]["budget_reset"]
          budget_thresholds?: number[]
          budget_type?: Database["public"]["Enums"]["budget_type"]
          budget_visible_to_members?: boolean
          client_id?: string | null
          color?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          due_date?: string | null
          estimated_minutes?: number | null
          external_id?: string | null
          external_url?: string | null
          fixed_fee?: number | null
          github_owner?: string | null
          github_repo?: string | null
          github_url?: string | null
          icon?: string | null
          id?: string
          integration_connection_id?: string | null
          lead_membership_id?: string | null
          mimas_id?: string | null
          name?: string
          organization_id?: string
          project_owner_membership_id?: string | null
          project_rate?: number | null
          project_type?: Database["public"]["Enums"]["project_type"]
          source_type?: Database["public"]["Enums"]["source_type"]
          start_date?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          team_id?: string | null
          updated_at?: string
          visibility?: Database["public"]["Enums"]["project_visibility"]
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_client_id_workspace_id_fkey"
            columns: ["client_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_integration_connection_id_fkey"
            columns: ["integration_connection_id"]
            isOneToOne: false
            referencedRelation: "integration_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_lead_membership_id_fkey"
            columns: ["lead_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_project_owner_membership_id_fkey"
            columns: ["project_owner_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_team_id_workspace_id_fkey"
            columns: ["team_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "projects_workspace_id_organization_id_fkey"
            columns: ["workspace_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      revenue_entries: {
        Row: {
          amount: number
          client_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          description: string
          id: string
          name: string
          organization_id: string
          revenue_date: string
          source: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string
          id?: string
          name: string
          organization_id: string
          revenue_date?: string
          source?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string
          id?: string
          name?: string
          organization_id?: string
          revenue_date?: string
          source?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "revenue_entries_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "revenue_entries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "revenue_entries_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      revenue_person_shares: {
        Row: {
          amount: number
          created_at: string
          id: string
          organization_id: string
          organization_membership_id: string
          percent: number
          project_share_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          organization_id: string
          organization_membership_id: string
          percent: number
          project_share_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          organization_id?: string
          organization_membership_id?: string
          percent?: number
          project_share_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "revenue_person_shares_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "revenue_person_shares_organization_membership_id_fkey"
            columns: ["organization_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "revenue_person_shares_project_share_id_fkey"
            columns: ["project_share_id"]
            isOneToOne: false
            referencedRelation: "revenue_project_shares"
            referencedColumns: ["id"]
          },
        ]
      }
      revenue_project_shares: {
        Row: {
          amount: number
          created_at: string
          id: string
          organization_id: string
          people_method: string
          percent: number
          period_end: string | null
          period_start: string | null
          project_id: string
          revenue_entry_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          organization_id: string
          people_method?: string
          percent: number
          period_end?: string | null
          period_start?: string | null
          project_id: string
          revenue_entry_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          organization_id?: string
          people_method?: string
          percent?: number
          period_end?: string | null
          period_start?: string | null
          project_id?: string
          revenue_entry_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "revenue_project_shares_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "revenue_project_shares_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "revenue_project_shares_revenue_entry_id_fkey"
            columns: ["revenue_entry_id"]
            isOneToOne: false
            referencedRelation: "revenue_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_expense_shares: {
        Row: {
          created_at: string
          id: string
          organization_membership_id: string
          share_amount: number
          share_percent: number | null
          shared_expense_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_membership_id: string
          share_amount: number
          share_percent?: number | null
          shared_expense_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_membership_id?: string
          share_amount?: number
          share_percent?: number | null
          shared_expense_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shared_expense_shares_organization_membership_id_fkey"
            columns: ["organization_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_expense_shares_shared_expense_id_fkey"
            columns: ["shared_expense_id"]
            isOneToOne: false
            referencedRelation: "shared_expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_expenses: {
        Row: {
          amount: number
          created_at: string
          created_by_membership_id: string
          currency: string
          id: string
          note: string | null
          organization_id: string
          paid_by_membership_id: string
          spent_on: string
          split_method: string
          title: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by_membership_id: string
          currency?: string
          id?: string
          note?: string | null
          organization_id: string
          paid_by_membership_id: string
          spent_on?: string
          split_method?: string
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by_membership_id?: string
          currency?: string
          id?: string
          note?: string | null
          organization_id?: string
          paid_by_membership_id?: string
          spent_on?: string
          split_method?: string
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shared_expenses_created_by_membership_id_fkey"
            columns: ["created_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_expenses_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_expenses_paid_by_membership_id_fkey"
            columns: ["paid_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_expenses_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_settlements: {
        Row: {
          amount: number
          created_at: string
          created_by_membership_id: string
          from_membership_id: string
          id: string
          note: string | null
          organization_id: string
          settled_on: string
          to_membership_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by_membership_id: string
          from_membership_id: string
          id?: string
          note?: string | null
          organization_id: string
          settled_on?: string
          to_membership_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by_membership_id?: string
          from_membership_id?: string
          id?: string
          note?: string | null
          organization_id?: string
          settled_on?: string
          to_membership_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shared_settlements_created_by_membership_id_fkey"
            columns: ["created_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_settlements_from_membership_id_fkey"
            columns: ["from_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_settlements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_settlements_to_membership_id_fkey"
            columns: ["to_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_settlements_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_conflicts: {
        Row: {
          created_at: string
          entity_type: string
          external_id: string
          id: string
          integration_connection_id: string
          internal_entity_id: string | null
          local_snapshot: NonNullable<Json>
          organization_id: string
          remote_snapshot: NonNullable<Json>
          resolution: string
          resolved_at: string | null
          resolved_by_membership_id: string | null
          sync_job_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_type: string
          external_id: string
          id?: string
          integration_connection_id: string
          internal_entity_id?: string | null
          local_snapshot?: NonNullable<Json>
          organization_id: string
          remote_snapshot?: NonNullable<Json>
          resolution?: string
          resolved_at?: string | null
          resolved_by_membership_id?: string | null
          sync_job_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          entity_type?: string
          external_id?: string
          id?: string
          integration_connection_id?: string
          internal_entity_id?: string | null
          local_snapshot?: NonNullable<Json>
          organization_id?: string
          remote_snapshot?: NonNullable<Json>
          resolution?: string
          resolved_at?: string | null
          resolved_by_membership_id?: string | null
          sync_job_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sync_conflicts_integration_connection_id_fkey"
            columns: ["integration_connection_id"]
            isOneToOne: false
            referencedRelation: "integration_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sync_conflicts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sync_conflicts_resolved_by_membership_id_fkey"
            columns: ["resolved_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sync_conflicts_sync_job_id_fkey"
            columns: ["sync_job_id"]
            isOneToOne: false
            referencedRelation: "sync_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_jobs: {
        Row: {
          attempts: number
          completed_at: string | null
          created_at: string
          direction: string
          error_message: string | null
          id: string
          integration_connection_id: string
          items_failed: number
          items_processed: number
          next_attempt_at: string
          organization_id: string
          processing_started_at: string | null
          started_at: string
          status: string
          target_external_ids: string[]
          trigger: string
          triggered_by_membership_id: string | null
          updated_at: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          completed_at?: string | null
          created_at?: string
          direction: string
          error_message?: string | null
          id?: string
          integration_connection_id: string
          items_failed?: number
          items_processed?: number
          next_attempt_at?: string
          organization_id: string
          processing_started_at?: string | null
          started_at?: string
          status?: string
          target_external_ids?: string[]
          trigger?: string
          triggered_by_membership_id?: string | null
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          attempts?: number
          completed_at?: string | null
          created_at?: string
          direction?: string
          error_message?: string | null
          id?: string
          integration_connection_id?: string
          items_failed?: number
          items_processed?: number
          next_attempt_at?: string
          organization_id?: string
          processing_started_at?: string | null
          started_at?: string
          status?: string
          target_external_ids?: string[]
          trigger?: string
          triggered_by_membership_id?: string | null
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sync_jobs_integration_connection_id_fkey"
            columns: ["integration_connection_id"]
            isOneToOne: false
            referencedRelation: "integration_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sync_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sync_jobs_triggered_by_membership_id_fkey"
            columns: ["triggered_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sync_jobs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_outbox: {
        Row: {
          attempts: number
          claimed_at: string | null
          connection_id: string
          created_at: string
          delivered_at: string | null
          entity_id: string
          entity_type: string
          event: string
          id: string
          last_error: string | null
          next_attempt_at: string
          organization_id: string
          project_id: string
          response_status: number | null
          seq: number
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claimed_at?: string | null
          connection_id: string
          created_at?: string
          delivered_at?: string | null
          entity_id: string
          entity_type: string
          event: string
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          organization_id: string
          project_id: string
          response_status?: number | null
          seq?: never
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          attempts?: number
          claimed_at?: string | null
          connection_id?: string
          created_at?: string
          delivered_at?: string | null
          entity_id?: string
          entity_type?: string
          event?: string
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          organization_id?: string
          project_id?: string
          response_status?: number | null
          seq?: never
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sync_outbox_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "integration_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sync_outbox_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sync_outbox_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      tags: {
        Row: {
          color: string | null
          created_at: string
          id: string
          name: string
          organization_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          id?: string
          name: string
          organization_id: string
          workspace_id: string
        }
        Update: {
          color?: string | null
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tags_workspace_id_organization_id_fkey"
            columns: ["workspace_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      task_assignees: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          id: string
          organization_membership_id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          id?: string
          organization_membership_id: string
          task_id: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          id?: string
          organization_membership_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_assignees_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_assignees_organization_membership_id_fkey"
            columns: ["organization_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_assignees_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_attachments: {
        Row: {
          created_at: string
          deleted_at: string | null
          file_name: string
          file_size: number | null
          id: string
          mime_type: string | null
          organization_id: string
          storage_path: string
          task_id: string
          uploaded_by_membership_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          file_name: string
          file_size?: number | null
          id?: string
          mime_type?: string | null
          organization_id: string
          storage_path: string
          task_id: string
          uploaded_by_membership_id?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          file_name?: string
          file_size?: number | null
          id?: string
          mime_type?: string | null
          organization_id?: string
          storage_path?: string
          task_id?: string
          uploaded_by_membership_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_attachments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_attachments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_attachments_uploaded_by_membership_id_fkey"
            columns: ["uploaded_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_attachments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      task_comments: {
        Row: {
          author_membership_id: string | null
          content: string
          created_at: string
          deleted_at: string | null
          id: string
          organization_id: string
          task_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          author_membership_id?: string | null
          content: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          organization_id: string
          task_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          author_membership_id?: string | null
          content?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          organization_id?: string
          task_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_comments_author_membership_id_fkey"
            columns: ["author_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_comments_task_id_workspace_id_fkey"
            columns: ["task_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "task_comments_workspace_id_organization_id_fkey"
            columns: ["workspace_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      task_dependencies: {
        Row: {
          created_at: string
          depends_on_task_id: string
          id: string
          organization_id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          depends_on_task_id: string
          id?: string
          organization_id: string
          task_id: string
        }
        Update: {
          created_at?: string
          depends_on_task_id?: string
          id?: string
          organization_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_dependencies_depends_on_task_id_fkey"
            columns: ["depends_on_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_dependencies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_dependencies_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_email_notifications: {
        Row: {
          created_at: string
          due_date: string | null
          id: string
          kind: string
          organization_membership_id: string
          sent_at: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          due_date?: string | null
          id?: string
          kind: string
          organization_membership_id: string
          sent_at?: string
          task_id: string
        }
        Update: {
          created_at?: string
          due_date?: string | null
          id?: string
          kind?: string
          organization_membership_id?: string
          sent_at?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_email_notifications_organization_membership_id_fkey"
            columns: ["organization_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_email_notifications_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_tags: {
        Row: {
          created_at: string
          id: string
          tag_id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          tag_id: string
          task_id: string
        }
        Update: {
          created_at?: string
          id?: string
          tag_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_tags_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "tags"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_tags_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          completed_at: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          description: string | null
          due_date: string | null
          estimated_minutes: number | null
          external_id: string | null
          external_url: string | null
          id: string
          integration_connection_id: string | null
          organization_id: string
          parent_task_id: string | null
          position: number
          priority: Database["public"]["Enums"]["task_priority"]
          project_id: string
          section_id: string | null
          source_type: Database["public"]["Enums"]["source_type"]
          start_date: string | null
          status: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          due_date?: string | null
          estimated_minutes?: number | null
          external_id?: string | null
          external_url?: string | null
          id?: string
          integration_connection_id?: string | null
          organization_id: string
          parent_task_id?: string | null
          position?: number
          priority?: Database["public"]["Enums"]["task_priority"]
          project_id: string
          section_id?: string | null
          source_type?: Database["public"]["Enums"]["source_type"]
          start_date?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          due_date?: string | null
          estimated_minutes?: number | null
          external_id?: string | null
          external_url?: string | null
          id?: string
          integration_connection_id?: string | null
          organization_id?: string
          parent_task_id?: string | null
          position?: number
          priority?: Database["public"]["Enums"]["task_priority"]
          project_id?: string
          section_id?: string | null
          source_type?: Database["public"]["Enums"]["source_type"]
          start_date?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_integration_connection_id_fkey"
            columns: ["integration_connection_id"]
            isOneToOne: false
            referencedRelation: "integration_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_parent_task_id_fkey"
            columns: ["parent_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_workspace_id_fkey"
            columns: ["project_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "tasks_section_id_project_id_fkey"
            columns: ["section_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_sections"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_workspace_id_organization_id_fkey"
            columns: ["workspace_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string
          id: string
          organization_membership_id: string
          team_id: string
          team_role: Database["public"]["Enums"]["team_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_membership_id: string
          team_id: string
          team_role?: Database["public"]["Enums"]["team_role"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_membership_id?: string
          team_id?: string
          team_role?: Database["public"]["Enums"]["team_role"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_organization_membership_id_fkey"
            columns: ["organization_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          color: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          description: string | null
          icon: string | null
          id: string
          name: string
          organization_id: string
          status: Database["public"]["Enums"]["team_status"]
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          name: string
          organization_id: string
          status?: Database["public"]["Enums"]["team_status"]
          updated_at?: string
          workspace_id: string
        }
        Update: {
          color?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          name?: string
          organization_id?: string
          status?: Database["public"]["Enums"]["team_status"]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teams_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_workspace_id_organization_id_fkey"
            columns: ["workspace_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      time_entries: {
        Row: {
          approval_status: Database["public"]["Enums"]["approval_status"]
          billable: boolean
          created_at: string
          created_by: string | null
          deleted_at: string | null
          description: string | null
          duration_seconds: number
          ended_at: string | null
          entry_date: string
          id: string
          lock_reason: string | null
          locked_at: string | null
          note: string | null
          organization_id: string
          organization_membership_id: string
          project_id: string | null
          source: Database["public"]["Enums"]["time_source"]
          started_at: string | null
          task_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          approval_status?: Database["public"]["Enums"]["approval_status"]
          billable?: boolean
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          duration_seconds?: number
          ended_at?: string | null
          entry_date: string
          id?: string
          lock_reason?: string | null
          locked_at?: string | null
          note?: string | null
          organization_id: string
          organization_membership_id: string
          project_id?: string | null
          source?: Database["public"]["Enums"]["time_source"]
          started_at?: string | null
          task_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          approval_status?: Database["public"]["Enums"]["approval_status"]
          billable?: boolean
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          duration_seconds?: number
          ended_at?: string | null
          entry_date?: string
          id?: string
          lock_reason?: string | null
          locked_at?: string | null
          note?: string | null
          organization_id?: string
          organization_membership_id?: string
          project_id?: string | null
          source?: Database["public"]["Enums"]["time_source"]
          started_at?: string | null
          task_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_organization_membership_id_fkey"
            columns: ["organization_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_project_id_workspace_id_fkey"
            columns: ["project_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "time_entries_task_id_workspace_id_fkey"
            columns: ["task_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "time_entries_workspace_id_organization_id_fkey"
            columns: ["workspace_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      time_off_requests: {
        Row: {
          created_at: string
          custom_hours: number | null
          end_date: string
          id: string
          note: string
          organization_id: string
          organization_membership_id: string
          portion: string
          reviewed_at: string | null
          reviewed_by_membership_id: string | null
          start_date: string
          status: string
          time_off_type_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          custom_hours?: number | null
          end_date: string
          id?: string
          note?: string
          organization_id: string
          organization_membership_id: string
          portion?: string
          reviewed_at?: string | null
          reviewed_by_membership_id?: string | null
          start_date: string
          status?: string
          time_off_type_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          custom_hours?: number | null
          end_date?: string
          id?: string
          note?: string
          organization_id?: string
          organization_membership_id?: string
          portion?: string
          reviewed_at?: string | null
          reviewed_by_membership_id?: string | null
          start_date?: string
          status?: string
          time_off_type_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_off_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_off_requests_organization_membership_id_fkey"
            columns: ["organization_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_off_requests_reviewed_by_membership_id_fkey"
            columns: ["reviewed_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_off_requests_time_off_type_id_fkey"
            columns: ["time_off_type_id"]
            isOneToOne: false
            referencedRelation: "time_off_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_off_requests_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      time_off_types: {
        Row: {
          color: string | null
          created_at: string
          id: string
          kind: string
          name: string
          organization_id: string
          paid: boolean
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          id?: string
          kind: string
          name: string
          organization_id: string
          paid?: boolean
          updated_at?: string
          workspace_id: string
        }
        Update: {
          color?: string | null
          created_at?: string
          id?: string
          kind?: string
          name?: string
          organization_id?: string
          paid?: boolean
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_off_types_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_off_types_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      timesheets: {
        Row: {
          approved_at: string | null
          approved_by_membership_id: string | null
          created_at: string
          id: string
          organization_id: string
          organization_membership_id: string
          period_end: string
          period_start: string
          rejected_at: string | null
          rejected_by_membership_id: string | null
          rejection_reason: string | null
          status: string
          submitted_at: string | null
          submitted_by_membership_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by_membership_id?: string | null
          created_at?: string
          id?: string
          organization_id: string
          organization_membership_id: string
          period_end: string
          period_start: string
          rejected_at?: string | null
          rejected_by_membership_id?: string | null
          rejection_reason?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by_membership_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          approved_at?: string | null
          approved_by_membership_id?: string | null
          created_at?: string
          id?: string
          organization_id?: string
          organization_membership_id?: string
          period_end?: string
          period_start?: string
          rejected_at?: string | null
          rejected_by_membership_id?: string | null
          rejection_reason?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by_membership_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "timesheets_approved_by_membership_id_fkey"
            columns: ["approved_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timesheets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timesheets_organization_membership_id_fkey"
            columns: ["organization_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timesheets_rejected_by_membership_id_fkey"
            columns: ["rejected_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timesheets_submitted_by_membership_id_fkey"
            columns: ["submitted_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timesheets_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      user_ui_preferences: {
        Row: {
          created_at: string
          id: string
          key: string
          organization_id: string
          updated_at: string
          user_id: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key: string
          organization_id: string
          updated_at?: string
          user_id: string
          value?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          organization_id?: string
          updated_at?: string
          user_id?: string
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "user_ui_preferences_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_api_keys: {
        Row: {
          created_at: string
          created_by_membership_id: string | null
          id: string
          key_hash: string
          label: string
          last_used_at: string | null
          last4: string
          organization_id: string
          purpose: string
          revoked_at: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_membership_id?: string | null
          id?: string
          key_hash: string
          label?: string
          last_used_at?: string | null
          last4: string
          organization_id: string
          purpose?: string
          revoked_at?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by_membership_id?: string | null
          id?: string
          key_hash?: string
          label?: string
          last_used_at?: string | null
          last4?: string
          organization_id?: string
          purpose?: string
          revoked_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_api_keys_created_by_membership_id_fkey"
            columns: ["created_by_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_api_keys_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_api_keys_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_memberships: {
        Row: {
          created_at: string
          id: string
          organization_membership_id: string
          status: Database["public"]["Enums"]["workspace_membership_status"]
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_membership_id: string
          status?: Database["public"]["Enums"]["workspace_membership_status"]
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_membership_id?: string
          status?: Database["public"]["Enums"]["workspace_membership_status"]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_memberships_organization_membership_id_fkey"
            columns: ["organization_membership_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_memberships_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_settings: {
        Row: {
          apps: NonNullable<Json>
          billing: NonNullable<Json>
          created_at: string
          health: NonNullable<Json>
          organization_id: string
          team: NonNullable<Json>
          timesheet_period: string
          tracking: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          apps?: NonNullable<Json>
          billing?: NonNullable<Json>
          created_at?: string
          health?: NonNullable<Json>
          organization_id: string
          team?: NonNullable<Json>
          timesheet_period?: string
          tracking?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          apps?: NonNullable<Json>
          billing?: NonNullable<Json>
          created_at?: string
          health?: NonNullable<Json>
          organization_id?: string
          team?: NonNullable<Json>
          timesheet_period?: string
          tracking?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_settings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          created_by: string | null
          currency: string
          deleted_at: string | null
          description: string | null
          id: string
          name: string
          organization_id: string
          slug: string | null
          status: Database["public"]["Enums"]["workspace_status"]
          timezone: string
          updated_at: string
          week_start: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          currency?: string
          deleted_at?: string | null
          description?: string | null
          id?: string
          name: string
          organization_id: string
          slug?: string | null
          status?: Database["public"]["Enums"]["workspace_status"]
          timezone?: string
          updated_at?: string
          week_start?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency?: string
          deleted_at?: string | null
          description?: string | null
          id?: string
          name?: string
          organization_id?: string
          slug?: string | null
          status?: Database["public"]["Enums"]["workspace_status"]
          timezone?: string
          updated_at?: string
          week_start?: number
        }
        Relationships: [
          {
            foreignKeyName: "workspaces_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspaces_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_invitation_for_me: {
        Args: { p_invitation_id: string }
        Returns: Json
      }
      accept_organization_invitation: {
        Args: { p_token: string }
        Returns: Json
      }
      active_member_count: {
        Args: { p_organization_id: string }
        Returns: number
      }
      add_project_members: {
        Args: {
          p_membership_ids: string[]
          p_project_id: string
          p_project_role?: Database["public"]["Enums"]["project_member_role"]
        }
        Returns: Json
      }
      add_task_comment: {
        Args: { p_content: string; p_task_id: string }
        Returns: Json
      }
      add_task_dependency: {
        Args: { p_depends_on_task_id: string; p_task_id: string }
        Returns: Json
      }
      add_task_tag: {
        Args: { p_tag_id: string; p_task_id: string }
        Returns: Json
      }
      add_team_members: {
        Args: {
          p_membership_ids: string[]
          p_team_id: string
          p_team_role?: Database["public"]["Enums"]["team_role"]
        }
        Returns: Json
      }
      approve_timesheet: { Args: { p_timesheet_id: string }; Returns: Json }
      assign_card_transaction: {
        Args: {
          p_allocations: Json
          p_category_id: string
          p_count_as_cost?: boolean
          p_remember?: boolean
          p_rule_id?: string
          p_transaction_id: string
        }
        Returns: undefined
      }
      assign_unmatched_update: {
        Args: { p_inbox_id: string; p_project_id: string }
        Returns: string
      }
      auto_stop_expired_timers: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      can_review_client_requirements: {
        Args: { p_project_id: string }
        Returns: boolean
      }
      change_organization_member_role: {
        Args: {
          membership_id: string
          new_role: Database["public"]["Enums"]["org_role"]
        }
        Returns: Json
      }
      change_project_member_role: {
        Args: {
          p_membership_id: string
          p_project_id: string
          p_project_role: Database["public"]["Enums"]["project_member_role"]
        }
        Returns: Json
      }
      change_project_owner: {
        Args: { p_membership_id: string; p_project_id: string }
        Returns: Json
      }
      change_team_role: {
        Args: {
          p_membership_id: string
          p_team_id: string
          p_team_role: Database["public"]["Enums"]["team_role"]
        }
        Returns: Json
      }
      clear_project_health_override: {
        Args: { p_project_id: string }
        Returns: undefined
      }
      company_overview: {
        Args: { p_today: string; p_week_start: string; p_workspace_id: string }
        Returns: Json
      }
      complete_sync_job: {
        Args: { p_error_message?: string; p_job_id: string; p_status: string }
        Returns: Json
      }
      create_initial_organization: {
        Args: {
          org_currency?: string
          org_name: string
          org_timezone?: string
          week_start?: number
          workspace_name?: string
        }
        Returns: Json
      }
      create_integration_connection: {
        Args: { p_config?: Json; p_provider: string; p_workspace_id: string }
        Returns: Json
      }
      create_organization_invitation: {
        Args: {
          p_email: string
          p_employment_type?: Database["public"]["Enums"]["employment_type"]
          p_job_title?: string
          p_organization_id: string
          p_role: Database["public"]["Enums"]["org_role"]
          p_team_ids?: string[]
          p_workspace_ids?: string[]
        }
        Returns: Json
      }
      create_project: {
        Args: {
          p_client_id?: string
          p_color?: string
          p_description?: string
          p_due_date?: string
          p_estimated_minutes?: number
          p_github_url?: string
          p_icon?: string
          p_lead_membership_id?: string
          p_member_ids?: string[]
          p_name: string
          p_owner_membership_id?: string
          p_project_type?: Database["public"]["Enums"]["project_type"]
          p_start_date?: string
          p_status?: Database["public"]["Enums"]["project_status"]
          p_team_id?: string
          p_visibility?: Database["public"]["Enums"]["project_visibility"]
          p_workspace_id: string
        }
        Returns: Json
      }
      create_project_from_template: {
        Args: {
          p_client_id?: string
          p_color?: string
          p_description?: string
          p_due_date?: string
          p_estimated_minutes?: number
          p_member_ids?: string[]
          p_name: string
          p_owner_membership_id?: string
          p_start_date?: string
          p_team_id?: string
          p_template_id?: string
          p_visibility?: Database["public"]["Enums"]["project_visibility"]
          p_workspace_id: string
        }
        Returns: Json
      }
      create_project_section: {
        Args: { p_name: string; p_project_id: string }
        Returns: Json
      }
      create_project_template_from_project: {
        Args: {
          p_description?: string
          p_include_tasks?: boolean
          p_name: string
          p_project_id: string
        }
        Returns: Json
      }
      create_task: {
        Args: {
          p_assignee_ids?: string[]
          p_description?: string
          p_due_date?: string
          p_estimated_minutes?: number
          p_parent_task_id?: string
          p_priority?: Database["public"]["Enums"]["task_priority"]
          p_project_id: string
          p_section_id?: string
          p_start_date?: string
          p_status?: Database["public"]["Enums"]["task_status"]
          p_tag_ids?: string[]
          p_title: string
        }
        Returns: Json
      }
      create_team: {
        Args: {
          p_color?: string
          p_description?: string
          p_icon?: string
          p_lead_ids?: string[]
          p_member_ids?: string[]
          p_name: string
          p_workspace_id: string
        }
        Returns: Json
      }
      create_time_entry: {
        Args: {
          p_billable?: boolean
          p_description?: string
          p_duration_seconds: number
          p_ended_at?: string
          p_entry_date: string
          p_note?: string
          p_project_id?: string
          p_started_at?: string
          p_task_id?: string
          p_workspace_id: string
        }
        Returns: Json
      }
      create_workspace: {
        Args: {
          p_currency?: string
          p_description?: string
          p_name: string
          p_organization_id: string
          p_timezone?: string
          p_week_start?: number
        }
        Returns: Json
      }
      create_workspace_api_key: {
        Args: { p_label?: string; p_workspace_id: string }
        Returns: {
          api_key: string
          key_id: string
        }[]
      }
      create_workspace_tag: {
        Args: { p_color?: string; p_name: string; p_workspace_id: string }
        Returns: Json
      }
      delete_project: { Args: { p_project_id: string }; Returns: Json }
      delete_project_section: {
        Args: { p_move_to_section_id?: string; p_section_id: string }
        Returns: Json
      }
      delete_project_update: {
        Args: { p_update_id: string }
        Returns: undefined
      }
      delete_revenue_entry: { Args: { p_id: string }; Returns: undefined }
      delete_task: { Args: { p_task_id: string }; Returns: Json }
      delete_task_attachment: {
        Args: { p_attachment_id: string }
        Returns: Json
      }
      delete_task_comment: { Args: { p_comment_id: string }; Returns: Json }
      delete_time_entry: { Args: { p_entry_id: string }; Returns: Json }
      delete_workspace: {
        Args: { p_target_workspace_id: string; p_workspace_id: string }
        Returns: Json
      }
      discard_timer: { Args: { p_timer_id: string }; Returns: Json }
      disconnect_integration: {
        Args: { p_connection_id: string }
        Returns: Json
      }
      dismiss_unmatched_update: {
        Args: { p_inbox_id: string }
        Returns: undefined
      }
      edit_project_update: {
        Args: { p_body: string; p_tag?: string; p_update_id: string }
        Returns: undefined
      }
      enqueue_sync_job: { Args: { p_connection_id: string }; Returns: Json }
      get_invitation_preview: { Args: { p_token: string }; Returns: Json }
      get_team_capacity: {
        Args: { p_workspace_id: string }
        Returns: {
          organization_membership_id: string
          weekly_capacity_minutes: number
        }[]
      }
      import_card_transactions: {
        Args: {
          p_file_name: string
          p_mapping: Json
          p_rows: Json
          p_workspace_id: string
        }
        Returns: {
          duplicates: number
          import_id: string
          inserted: number
        }[]
      }
      inhouse_sync_active: {
        Args: { p_workspace_id: string }
        Returns: boolean
      }
      list_pending_timesheet_approvals: {
        Args: { p_workspace_id: string }
        Returns: {
          id: string
          member_name: string
          membership_id: string
          period_end: string
          period_start: string
          submitted_at: string
          total_seconds: number
        }[]
      }
      list_timesheet_approvals: {
        Args: { p_status?: string; p_workspace_id: string }
        Returns: {
          decided_at: string
          id: string
          member_name: string
          membership_id: string
          period_end: string
          period_start: string
          rejection_reason: string
          status: string
          submitted_at: string
          total_seconds: number
        }[]
      }
      member_monthly_hours: {
        Args: {
          p_month: string
          p_months_back?: number
          p_workspace_id: string
        }
        Returns: {
          billable_hours: number
          membership_id: string
          month: string
          total_hours: number
        }[]
      }
      member_project_status: {
        Args: { p_membership_id?: string; p_workspace_id: string }
        Returns: {
          done_tasks: number
          hours: number
          membership_id: string
          open_tasks: number
          project_id: string
          project_name: string
          status: string
        }[]
      }
      move_task: {
        Args: { p_position?: number; p_section_id?: string; p_task_id: string }
        Returns: Json
      }
      my_new_client_requirements: {
        Args: Record<PropertyKey, never>
        Returns: {
          latest_at: string
          new_count: number
          project_id: string
          project_name: string
        }[]
      }
      my_platform_admin: {
        Args: Record<PropertyKey, never>
        Returns: {
          role: Database["public"]["Enums"]["platform_admin_role"]
          status: Database["public"]["Enums"]["platform_admin_status"]
        }[]
      }
      pending_invitations_for_me: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      pending_task_due_reminders: {
        Args: { p_limit?: number }
        Returns: {
          due_date: string
          email: string
          full_name: string
          kind: string
          organization_membership_id: string
          project_id: string
          project_name: string
          task_id: string
          title: string
        }[]
      }
      platform_list_admins: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email: string
          full_name: string
          id: string
          role: Database["public"]["Enums"]["platform_admin_role"]
          status: Database["public"]["Enums"]["platform_admin_status"]
          user_id: string
        }[]
      }
      platform_list_customers: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          full_name: string
          joined_at: string
          organization_id: string
          organization_name: string
          role: Database["public"]["Enums"]["org_role"]
          status: Database["public"]["Enums"]["membership_status"]
          user_id: string
        }[]
      }
      platform_list_organizations: {
        Args: Record<PropertyKey, never>
        Returns: {
          billing_type: Database["public"]["Enums"]["billing_type"]
          created_at: string
          current_period_end: string
          current_period_start: string
          id: string
          last_payment_at: string
          last_payment_status: string
          member_count: number
          name: string
          owner_email: string
          owner_name: string
          plan_key: string
          seat_quantity: number
          status: Database["public"]["Enums"]["org_status"]
          subscription_status: string
          workspace_count: number
        }[]
      }
      platform_set_organization_status: {
        Args: {
          _organization_id: string
          _status: Database["public"]["Enums"]["org_status"]
        }
        Returns: {
          created_at: string
          created_by: string | null
          default_currency: string
          default_timezone: string
          deleted_at: string | null
          id: string
          logo_url: string | null
          name: string
          slug: string | null
          status: Database["public"]["Enums"]["org_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "organizations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      post_project_update: {
        Args: { p_body: string; p_project_id: string; p_tag?: string }
        Returns: string
      }
      project_cost_breakdown: {
        Args: { p_month: string; p_project_id: string; p_workspace_id: string }
        Returns: {
          fraction: number
          labor_cost: number
          member_name: string
          membership_id: string
          monthly_rate: number
          project_hours: number
          total_hours: number
        }[]
      }
      project_costs: {
        Args: { p_workspace_id: string; p_year: number }
        Returns: {
          client_id: string
          client_name: string
          currency: string
          labor_cost: number
          month: string
          project_archived: boolean
          project_id: string
          project_name: string
          project_type: Database["public"]["Enums"]["project_type"]
          skipped_rate_count: number
          tech_cost: number
          total_cost: number
        }[]
      }
      project_health: {
        Args: { p_project_ids?: string[]; p_workspace_id: string }
        Returns: {
          days_to_due: number
          health: Database["public"]["Enums"]["project_health"]
          open_tasks: number
          overdue_open_tasks: number
          overridden: boolean
          override_by: string
          override_reason: string
          project_id: string
          reason: string
        }[]
      }
      project_sync_state: { Args: { p_project_id: string }; Returns: Json }
      record_sync_conflict: {
        Args: {
          p_connection_id: string
          p_entity_type: string
          p_external_id: string
          p_internal_entity_id: string
          p_job_id: string
          p_local: Json
          p_remote: Json
        }
        Returns: Json
      }
      record_sync_progress: {
        Args: {
          p_error_message?: string
          p_items_failed?: number
          p_items_processed?: number
          p_job_id: string
        }
        Returns: Json
      }
      register_task_attachment: {
        Args: {
          p_file_name: string
          p_file_size?: number
          p_mime_type?: string
          p_storage_path: string
          p_task_id: string
        }
        Returns: Json
      }
      reject_timesheet: {
        Args: { p_reason: string; p_timesheet_id: string }
        Returns: Json
      }
      remove_project_member: {
        Args: { p_membership_id: string; p_project_id: string }
        Returns: Json
      }
      remove_task_dependency: {
        Args: { p_depends_on_task_id: string; p_task_id: string }
        Returns: Json
      }
      remove_task_tag: {
        Args: { p_tag_id: string; p_task_id: string }
        Returns: Json
      }
      remove_team_member: {
        Args: { p_membership_id: string; p_team_id: string }
        Returns: Json
      }
      reopen_timesheet: {
        Args: { p_reason: string; p_timesheet_id: string }
        Returns: Json
      }
      reorder_project_sections: {
        Args: { p_project_id: string; p_section_ids: string[] }
        Returns: Json
      }
      reorder_tasks: {
        Args: {
          p_project_id: string
          p_section_id: string
          p_task_ids: string[]
        }
        Returns: Json
      }
      report_hours: {
        Args: {
          p_approved_only?: boolean
          p_client_ids?: string[]
          p_from: string
          p_membership_ids?: string[]
          p_project_ids?: string[]
          p_project_type?: Database["public"]["Enums"]["project_type"]
          p_to: string
          p_workspace_id: string
        }
        Returns: {
          billable_seconds: number
          client_deleted: boolean
          client_id: string
          client_name: string
          entry_count: number
          member_name: string
          membership_id: string
          month: string
          project_archived: boolean
          project_id: string
          project_name: string
          project_type: Database["public"]["Enums"]["project_type"]
          total_seconds: number
        }[]
      }
      resend_organization_invitation: {
        Args: { p_invitation_id: string }
        Returns: Json
      }
      resolve_client_requirement: {
        Args: { p_id: string; p_status: string; p_task_id?: string }
        Returns: undefined
      }
      resolve_sync_conflict: {
        Args: { p_conflict_id: string; p_resolution: string }
        Returns: Json
      }
      retry_failed_sync_deliveries: {
        Args: { p_connection_id: string }
        Returns: number
      }
      revoke_organization_invitation: {
        Args: { p_invitation_id: string }
        Returns: Json
      }
      revoke_workspace_api_key: {
        Args: { p_key_id: string }
        Returns: undefined
      }
      save_card_rule: {
        Args: {
          p_allocations: Json
          p_category_id: string
          p_count_as_cost: boolean
          p_match_type: string
          p_pattern: string
          p_priority: number
          p_rule_id: string
          p_workspace_id: string
        }
        Returns: string
      }
      save_revenue_entry: { Args: { payload: Json }; Returns: string }
      save_shared_expense: {
        Args: { p_expense: Json; p_shares: Json }
        Returns: string
      }
      service_apply_inhouse_event: {
        Args: { p_key_hash: string; p_payload: Json }
        Returns: Json
      }
      service_claim_sync_jobs: {
        Args: { p_limit?: number }
        Returns: {
          attempts: number
          id: string
          integration_connection_id: string
          organization_id: string
          target_external_ids: string[]
          trigger: string
          triggered_by_membership_id: string
          workspace_id: string
        }[]
      }
      service_claim_sync_outbox: {
        Args: { p_limit?: number; p_organization_id?: string }
        Returns: Json
      }
      service_complete_sync_job: {
        Args: { p_error_message?: string; p_job_id: string; p_status: string }
        Returns: Json
      }
      service_connect_integration: {
        Args: {
          p_config?: Json
          p_credentials?: Json
          p_membership_id: string
          p_organization_id: string
          p_provider: string
          p_workspace_id: string
        }
        Returns: Json
      }
      service_enqueue_sync_job: {
        Args: {
          p_connection_id: string
          p_membership_id?: string
          p_target_ids?: string[]
          p_trigger: string
        }
        Returns: Json
      }
      service_finish_sync_outbox: {
        Args: {
          p_error?: string
          p_external_id?: string
          p_id: string
          p_ok: boolean
          p_retry_seconds?: number
          p_status?: number
        }
        Returns: undefined
      }
      service_ingest_project_update: {
        Args: { p_key_hash: string; p_payload: Json }
        Returns: Json
      }
      service_log_inbound: {
        Args: {
          p_error: string
          p_external_id: string
          p_key_hash: string
          p_status: number
        }
        Returns: undefined
      }
      service_log_push_create_job: {
        Args: {
          p_connection_id: string
          p_error_message?: string
          p_items_failed?: number
          p_items_processed?: number
          p_membership_id?: string
          p_status: string
          p_target_ids?: string[]
        }
        Returns: Json
      }
      service_read_integration_credentials: {
        Args: { p_connection_id: string }
        Returns: Json
      }
      service_record_sync_conflict: {
        Args: {
          p_connection_id: string
          p_entity_type: string
          p_external_id: string
          p_internal_entity_id: string
          p_job_id: string
          p_local: Json
          p_remote: Json
        }
        Returns: Json
      }
      service_record_sync_progress: {
        Args: {
          p_error_message?: string
          p_items_failed?: number
          p_items_processed?: number
          p_job_id: string
        }
        Returns: Json
      }
      service_requeue_stale_sync_jobs: {
        Args: { p_max_age?: string }
        Returns: number
      }
      service_requeue_sync_job: {
        Args: { p_delay_seconds?: number; p_job_id: string; p_reason?: string }
        Returns: Json
      }
      service_set_connection_state: {
        Args: { p_config?: Json; p_connection_id: string; p_status?: string }
        Returns: Json
      }
      service_start_sync_job: {
        Args: {
          p_connection_id: string
          p_direction: string
          p_membership_id?: string
        }
        Returns: Json
      }
      service_upsert_external_mapping: {
        Args: {
          p_connection_id: string
          p_entity_type: string
          p_external_id: string
          p_external_parent_id?: string
          p_external_url?: string
          p_internal_entity_id: string
          p_sync_hash?: string
        }
        Returns: Json
      }
      service_write_integration_credentials: {
        Args: { p_connection_id: string; p_credentials: Json }
        Returns: Json
      }
      set_card_transaction_status: {
        Args: { p_status: string; p_transaction_id: string }
        Returns: undefined
      }
      set_integration_credentials: {
        Args: { p_connection_id: string; p_credentials: Json }
        Returns: Json
      }
      set_member_status: {
        Args: {
          p_membership_id: string
          p_status: Database["public"]["Enums"]["membership_status"]
        }
        Returns: Json
      }
      set_member_teams: {
        Args: { p_membership_id: string; p_team_ids: string[] }
        Returns: Json
      }
      set_member_workspace_access: {
        Args: { p_membership_id: string; p_workspace_ids: string[] }
        Returns: Json
      }
      set_mimas_id: {
        Args: { p_entity: string; p_id: string; p_mimas_id: string }
        Returns: undefined
      }
      set_project_archived: {
        Args: { p_archived: boolean; p_project_id: string }
        Returns: Json
      }
      set_project_category: {
        Args: {
          p_client_id: string
          p_project_id: string
          p_project_type: Database["public"]["Enums"]["project_type"]
        }
        Returns: undefined
      }
      set_project_client_emails: {
        Args: { p_emails: string[]; p_project_id: string }
        Returns: undefined
      }
      set_project_health_override: {
        Args: {
          p_project_id: string
          p_reason: string
          p_status: Database["public"]["Enums"]["project_health"]
        }
        Returns: undefined
      }
      set_project_sync: {
        Args: {
          p_enabled: boolean
          p_external_id?: string
          p_project_id: string
        }
        Returns: Json
      }
      set_project_team: {
        Args: { p_project_id: string; p_team_id?: string }
        Returns: Json
      }
      set_task_assignees: {
        Args: { p_membership_ids: string[]; p_task_id: string }
        Returns: Json
      }
      set_task_status: {
        Args: {
          p_status: Database["public"]["Enums"]["task_status"]
          p_task_id: string
        }
        Returns: Json
      }
      set_team_status: {
        Args: {
          p_status: Database["public"]["Enums"]["team_status"]
          p_team_id: string
        }
        Returns: Json
      }
      set_workspace_health_thresholds: {
        Args: {
          p_approaching_days: number
          p_overdue_task_percent: number
          p_workspace_id: string
        }
        Returns: Json
      }
      set_workspace_timesheet_period: {
        Args: { p_period: string; p_workspace_id: string }
        Returns: undefined
      }
      start_sync_job: {
        Args: { p_connection_id: string; p_direction: string }
        Returns: Json
      }
      start_timer: {
        Args: {
          p_description?: string
          p_project_id?: string
          p_task_id?: string
          p_workspace_id: string
        }
        Returns: Json
      }
      stop_timer: {
        Args: { p_billable?: boolean; p_timer_id: string }
        Returns: Json
      }
      submit_timesheet: {
        Args: { p_period_start: string; p_workspace_id: string }
        Returns: Json
      }
      submit_timesheet_period: {
        Args: { p_date: string; p_workspace_id: string }
        Returns: Json
      }
      suggest_card_assignments: {
        Args: { p_workspace_id: string }
        Returns: {
          allocations: Json
          category_id: string
          count_as_cost: boolean
          match_type: string
          pattern: string
          rule_id: string
          transaction_id: string
        }[]
      }
      team_progress: {
        Args: { p_month: string; p_workspace_id: string }
        Returns: {
          completed_tasks: number
          completed_with_due: number
          membership_id: string
          on_time_tasks: number
          open_due_tasks: number
          planned_hours: number
          tracked_hours: number
        }[]
      }
      toggle_project_favorite: {
        Args: { p_favorite: boolean; p_project_id: string }
        Returns: Json
      }
      transfer_organization_ownership: {
        Args: { target_membership_id: string }
        Returns: Json
      }
      update_active_timer: {
        Args: {
          p_description?: string
          p_project_id?: string
          p_task_id?: string
          p_timer_id: string
        }
        Returns: Json
      }
      update_integration_config: {
        Args: { p_config: Json; p_connection_id: string }
        Returns: Json
      }
      update_member_details: {
        Args: {
          p_employment_type?: Database["public"]["Enums"]["employment_type"]
          p_job_title?: string
          p_membership_id: string
        }
        Returns: Json
      }
      update_project: {
        Args: {
          p_billing_method?: Database["public"]["Enums"]["billing_method"]
          p_budget_includes_expenses?: boolean
          p_budget_limit?: number
          p_budget_prevent_tracking?: boolean
          p_budget_reset?: Database["public"]["Enums"]["budget_reset"]
          p_budget_thresholds?: number[]
          p_budget_type?: Database["public"]["Enums"]["budget_type"]
          p_budget_visible_to_members?: boolean
          p_client_id?: string
          p_color?: string
          p_description?: string
          p_due_date?: string
          p_estimated_minutes?: number
          p_fixed_fee?: number
          p_github_url?: string
          p_icon?: string
          p_lead_membership_id?: string
          p_name: string
          p_project_id: string
          p_project_rate?: number
          p_project_type?: Database["public"]["Enums"]["project_type"]
          p_start_date?: string
          p_status?: Database["public"]["Enums"]["project_status"]
          p_team_id?: string
          p_update_github?: boolean
          p_update_lead?: boolean
          p_visibility?: Database["public"]["Enums"]["project_visibility"]
        }
        Returns: Json
      }
      update_project_section: {
        Args: { p_name: string; p_section_id: string }
        Returns: Json
      }
      update_task: {
        Args: {
          p_description?: string
          p_due_date?: string
          p_estimated_minutes?: number
          p_priority?: Database["public"]["Enums"]["task_priority"]
          p_section_id?: string
          p_start_date?: string
          p_status?: Database["public"]["Enums"]["task_status"]
          p_task_id: string
          p_title: string
        }
        Returns: Json
      }
      update_task_comment: {
        Args: { p_comment_id: string; p_content: string }
        Returns: Json
      }
      update_task_patch: {
        Args: { p_patch: Json; p_task_id: string }
        Returns: Json
      }
      update_team: {
        Args: {
          p_color?: string
          p_description?: string
          p_icon?: string
          p_name?: string
          p_team_id: string
        }
        Returns: Json
      }
      update_time_entry: {
        Args: {
          p_billable?: boolean
          p_description?: string
          p_duration_seconds?: number
          p_ended_at?: string
          p_entry_date?: string
          p_entry_id: string
          p_note?: string
          p_project_id?: string
          p_started_at?: string
          p_task_id?: string
        }
        Returns: Json
      }
      upsert_external_mapping: {
        Args: {
          p_connection_id: string
          p_entity_type: string
          p_external_id: string
          p_external_url?: string
          p_internal_entity_id: string
          p_sync_hash?: string
        }
        Returns: Json
      }
    }
    Enums: {
      approval_status: "draft" | "submitted" | "approved" | "rejected"
      billing_method:
        | "non_billable"
        | "project_rate"
        | "member_rate"
        | "fixed_fee"
      billing_type: "stripe" | "internal" | "comped"
      budget_reset:
        | "never"
        | "daily"
        | "weekly"
        | "monthly"
        | "quarterly"
        | "yearly"
      budget_type: "none" | "hours" | "money"
      client_status: "active" | "archived"
      employment_type: "employee" | "contractor"
      integration_status:
        | "not_connected"
        | "connected"
        | "error"
        | "disconnected"
        | "expired"
      invitation_status: "pending" | "accepted" | "expired" | "revoked"
      membership_status: "invited" | "active" | "suspended" | "removed"
      org_role: "owner" | "admin" | "manager" | "member" | "guest"
      org_status: "active" | "suspended" | "cancelled"
      platform_admin_role: "super_admin" | "support"
      platform_admin_status: "active" | "suspended"
      project_health:
        | "on_track"
        | "approaching_late"
        | "overdue"
        | "no_due_date"
      project_member_role: "owner" | "manager" | "member"
      project_status:
        | "planned"
        | "active"
        | "on_hold"
        | "completed"
        | "archived"
      project_type: "client" | "internal" | "radar"
      project_visibility: "workspace" | "private"
      source_type:
        | "internal"
        | "asana"
        | "clickup"
        | "jira"
        | "linear"
        | "monday"
        | "trello"
        | "notion"
        | "basecamp"
        | "github"
        | "gitlab"
        | "todoist"
        | "other"
      task_priority: "low" | "normal" | "high" | "urgent"
      task_status:
        | "todo"
        | "in_progress"
        | "blocked"
        | "completed"
        | "cancelled"
      team_role: "lead" | "member"
      team_status: "active" | "archived"
      time_source: "timer" | "manual" | "integration" | "admin_adjustment"
      workspace_membership_status: "active" | "inactive"
      workspace_status: "active" | "archived"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      approval_status: ["draft", "submitted", "approved", "rejected"],
      billing_method: [
        "non_billable",
        "project_rate",
        "member_rate",
        "fixed_fee",
      ],
      billing_type: ["stripe", "internal", "comped"],
      budget_reset: [
        "never",
        "daily",
        "weekly",
        "monthly",
        "quarterly",
        "yearly",
      ],
      budget_type: ["none", "hours", "money"],
      client_status: ["active", "archived"],
      employment_type: ["employee", "contractor"],
      integration_status: [
        "not_connected",
        "connected",
        "error",
        "disconnected",
        "expired",
      ],
      invitation_status: ["pending", "accepted", "expired", "revoked"],
      membership_status: ["invited", "active", "suspended", "removed"],
      org_role: ["owner", "admin", "manager", "member", "guest"],
      org_status: ["active", "suspended", "cancelled"],
      platform_admin_role: ["super_admin", "support"],
      platform_admin_status: ["active", "suspended"],
      project_health: [
        "on_track",
        "approaching_late",
        "overdue",
        "no_due_date",
      ],
      project_member_role: ["owner", "manager", "member"],
      project_status: ["planned", "active", "on_hold", "completed", "archived"],
      project_type: ["client", "internal", "radar"],
      project_visibility: ["workspace", "private"],
      source_type: [
        "internal",
        "asana",
        "clickup",
        "jira",
        "linear",
        "monday",
        "trello",
        "notion",
        "basecamp",
        "github",
        "gitlab",
        "todoist",
        "other",
      ],
      task_priority: ["low", "normal", "high", "urgent"],
      task_status: ["todo", "in_progress", "blocked", "completed", "cancelled"],
      team_role: ["lead", "member"],
      team_status: ["active", "archived"],
      time_source: ["timer", "manual", "integration", "admin_adjustment"],
      workspace_membership_status: ["active", "inactive"],
      workspace_status: ["active", "archived"],
    },
  },
} as const
