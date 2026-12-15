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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string
          created_at: string
          entity: string
          entity_id: string | null
          id: string
          ip_address: unknown
          new_data: Json | null
          old_data: Json | null
          profile_id: string | null
          venue_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity: string
          entity_id?: string | null
          id?: string
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          profile_id?: string | null
          venue_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: string
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          profile_id?: string | null
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_log_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      blocked_phones: {
        Row: {
          created_at: string
          id: string
          phone: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          phone: string
          venue_id: string
        }
        Update: {
          created_at?: string
          id?: string
          phone?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocked_phones_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          amount_paid: number
          cancel_token: string | null
          class_id: string | null
          court_id: string
          created_at: string
          created_by: string | null
          customer_name: string | null
          customer_phone: string | null
          deposit_amount: number | null
          extras_in_deposit: boolean
          extras_total: number
          hold_expires_at: string | null
          id: string
          kind: Database["public"]["Enums"]["booking_kind"]
          mp_order_id: string | null
          paid_at: string | null
          paid_by: string | null
          paid_method: string | null
          payment_status: Database["public"]["Enums"]["payment_status"]
          period: unknown
          player_id: string | null
          price_total: number | null
          recurring_id: string | null
          source: Database["public"]["Enums"]["booking_source"]
          status: Database["public"]["Enums"]["booking_status"]
          updated_at: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paid?: number
          cancel_token?: string | null
          class_id?: string | null
          court_id: string
          created_at?: string
          created_by?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          deposit_amount?: number | null
          extras_in_deposit?: boolean
          extras_total?: number
          hold_expires_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["booking_kind"]
          mp_order_id?: string | null
          paid_at?: string | null
          paid_by?: string | null
          paid_method?: string | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          period: unknown
          player_id?: string | null
          price_total?: number | null
          recurring_id?: string | null
          source?: Database["public"]["Enums"]["booking_source"]
          status?: Database["public"]["Enums"]["booking_status"]
          updated_at?: string
          venue_id: string
        }
        Update: {
          amount_paid?: number
          cancel_token?: string | null
          class_id?: string | null
          court_id?: string
          created_at?: string
          created_by?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          deposit_amount?: number | null
          extras_in_deposit?: boolean
          extras_total?: number
          hold_expires_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["booking_kind"]
          mp_order_id?: string | null
          paid_at?: string | null
          paid_by?: string | null
          paid_method?: string | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          period?: unknown
          player_id?: string | null
          price_total?: number | null
          recurring_id?: string | null
          source?: Database["public"]["Enums"]["booking_source"]
          status?: Database["public"]["Enums"]["booking_status"]
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bookings_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_court_venue_fkey"
            columns: ["court_id", "venue_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id", "venue_id"]
          },
          {
            foreignKeyName: "bookings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_recurring_id_fkey"
            columns: ["recurring_id"]
            isOneToOne: false
            referencedRelation: "recurring_bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      classes: {
        Row: {
          capacity: number
          coach_name: string
          coach_phone: string
          court_id: string
          created_at: string
          created_by: string | null
          days: number[]
          deleted_at: string | null
          end_time: string
          id: string
          name: string
          price: number
          start_time: string
          taken: number
          updated_at: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          capacity: number
          coach_name: string
          coach_phone: string
          court_id: string
          created_at?: string
          created_by?: string | null
          days: number[]
          deleted_at?: string | null
          end_time: string
          id?: string
          name: string
          price?: number
          start_time: string
          taken?: number
          updated_at?: string
          venue_id: string
        }
        Update: {
          capacity?: number
          coach_name?: string
          coach_phone?: string
          court_id?: string
          created_at?: string
          created_by?: string | null
          days?: number[]
          deleted_at?: string | null
          end_time?: string
          id?: string
          name?: string
          price?: number
          start_time?: string
          taken?: number
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "classes_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "classes_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      court_hours: {
        Row: {
          close_time: string
          court_id: string
          created_at: string
          id: string
          open_time: string
          updated_at: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          close_time: string
          court_id: string
          created_at?: string
          id?: string
          open_time: string
          updated_at?: string
          weekday: number
        }
        Update: {
          close_time?: string
          court_id?: string
          created_at?: string
          id?: string
          open_time?: string
          updated_at?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "court_hours_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
        ]
      }
      court_prices: {
        Row: {
          court_id: string
          created_at: string
          from_time: string
          id: string
          price: number
          to_time: string
          updated_at: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          court_id: string
          created_at?: string
          from_time: string
          id?: string
          price: number
          to_time: string
          updated_at?: string
          weekday: number
        }
        Update: {
          court_id?: string
          created_at?: string
          from_time?: string
          id?: string
          price?: number
          to_time?: string
          updated_at?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "court_prices_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
        ]
      }
      courts: {
        Row: {
          active: boolean
          covered: boolean
          created_at: string
          format: string | null
          has_locker_room: boolean
          id: string
          lit: boolean
          name: string
          notes: string | null
          slot_minutes: number
          sport_id: string
          surface: string | null
          updated_at: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          covered?: boolean
          created_at?: string
          format?: string | null
          has_locker_room?: boolean
          id?: string
          lit?: boolean
          name: string
          notes?: string | null
          slot_minutes: number
          sport_id: string
          surface?: string | null
          updated_at?: string
          venue_id: string
        }
        Update: {
          active?: boolean
          covered?: boolean
          created_at?: string
          format?: string | null
          has_locker_room?: boolean
          id?: string
          lit?: boolean
          name?: string
          notes?: string | null
          slot_minutes?: number
          sport_id?: string
          surface?: string | null
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "courts_sport_id_fkey"
            columns: ["sport_id"]
            isOneToOne: false
            referencedRelation: "sports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courts_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      localities: {
        Row: {
          created_at: string
          id: string
          lat: number
          lng: number
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          lat: number
          lng: number
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          lat?: number
          lng?: number
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      mp_accounts: {
        Row: {
          access_token_enc: string
          created_at: string
          expires_at: string
          id: string
          mp_email: string | null
          mp_user_id: string
          refresh_token_enc: string
          updated_at: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          access_token_enc: string
          created_at?: string
          expires_at: string
          id?: string
          mp_email?: string | null
          mp_user_id: string
          refresh_token_enc: string
          updated_at?: string
          venue_id: string
        }
        Update: {
          access_token_enc?: string
          created_at?: string
          expires_at?: string
          id?: string
          mp_email?: string | null
          mp_user_id?: string
          refresh_token_enc?: string
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_accounts_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: true
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_outbox: {
        Row: {
          attempts: number
          created_at: string
          id: string
          next_attempt_at: string
          payload: NonNullable<Json>
          status: Database["public"]["Enums"]["notification_status"]
          type: string
          updated_at: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          id?: string
          next_attempt_at?: string
          payload?: NonNullable<Json>
          status?: Database["public"]["Enums"]["notification_status"]
          type: string
          updated_at?: string
          venue_id: string
        }
        Update: {
          attempts?: number
          created_at?: string
          id?: string
          next_attempt_at?: string
          payload?: NonNullable<Json>
          status?: Database["public"]["Enums"]["notification_status"]
          type?: string
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_outbox_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          booking_id: string
          created_at: string
          currency: string
          id: string
          mp_order_id: string | null
          mp_payment_id: string
          platform_fee: number
          raw: NonNullable<Json>
          status: string
          type: Database["public"]["Enums"]["payment_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          booking_id: string
          created_at?: string
          currency?: string
          id?: string
          mp_order_id?: string | null
          mp_payment_id: string
          platform_fee?: number
          raw?: NonNullable<Json>
          status: string
          type: Database["public"]["Enums"]["payment_type"]
          updated_at?: string
        }
        Update: {
          amount?: number
          booking_id?: string
          created_at?: string
          currency?: string
          id?: string
          mp_order_id?: string | null
          mp_payment_id?: string
          platform_fee?: number
          raw?: NonNullable<Json>
          status?: string
          type?: Database["public"]["Enums"]["payment_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          low_at: number
          name: string
          photo_path: string | null
          price: number
          show_in_app: boolean
          stock: number | null
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          low_at?: number
          name: string
          photo_path?: string | null
          price: number
          show_in_app?: boolean
          stock?: number | null
          updated_at?: string
          updated_by?: string | null
          venue_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          low_at?: number
          name?: string
          photo_path?: string | null
          price?: number
          show_in_app?: boolean
          stock?: number | null
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          profile_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          profile_id: string
          updated_at?: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ranking_players: {
        Row: {
          category: number
          created_at: string
          id: string
          name: string
          points: number
          rama: string
          updated_at: string
          updated_by: string | null
          venue_id: string
          wins: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          category: number
          created_at?: string
          id?: string
          name: string
          points?: number
          rama: string
          updated_at?: string
          updated_by?: string | null
          venue_id: string
          wins?: NonNullable<Json>
        }
        Update: {
          category?: number
          created_at?: string
          id?: string
          name?: string
          points?: number
          rama?: string
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
          wins?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "ranking_players_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limit_hits: {
        Row: {
          bucket: string
          hits: number
          key_hash: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          hits?: number
          key_hash: string
          window_start: string
        }
        Update: {
          bucket?: string
          hits?: number
          key_hash?: string
          window_start?: string
        }
        Relationships: []
      }
      recurring_bookings: {
        Row: {
          active: boolean
          court_id: string
          created_at: string
          created_by: string | null
          customer_name: string
          customer_phone: string
          duration_min: number
          ends_on: string | null
          id: string
          start_time: string
          starts_on: string
          updated_at: string
          venue_id: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          court_id: string
          created_at?: string
          created_by?: string | null
          customer_name: string
          customer_phone: string
          duration_min: number
          ends_on?: string | null
          id?: string
          start_time: string
          starts_on: string
          updated_at?: string
          venue_id: string
          weekday: number
        }
        Update: {
          active?: boolean
          court_id?: string
          created_at?: string
          created_by?: string | null
          customer_name?: string
          customer_phone?: string
          duration_min?: number
          ends_on?: string | null
          id?: string
          start_time?: string
          starts_on?: string
          updated_at?: string
          venue_id?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "recurring_bookings_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_bookings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_bookings_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_items: {
        Row: {
          id: string
          name: string
          product_id: string | null
          qty: number
          sale_id: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          product_id?: string | null
          qty: number
          sale_id: string
          unit_price: number
        }
        Update: {
          id?: string
          name?: string
          product_id?: string | null
          qty?: number
          sale_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          booking_id: string | null
          created_at: string
          created_by: string | null
          id: string
          method: string
          paid_at: string | null
          paid_method: string | null
          source: string
          total: number
          venue_id: string
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          booking_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          method: string
          paid_at?: string | null
          paid_method?: string | null
          source: string
          total: number
          venue_id: string
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          booking_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          method?: string
          paid_at?: string | null
          paid_method?: string | null
          source?: string
          total?: number
          venue_id?: string
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sports: {
        Row: {
          created_at: string
          default_slot_minutes: number
          id: string
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          default_slot_minutes: number
          id?: string
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_slot_minutes?: number
          id?: string
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      stock_movements: {
        Row: {
          created_at: string
          created_by: string | null
          delta: number
          id: string
          product_id: string
          reason: string
          sale_id: string | null
          stock_after: number | null
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          delta: number
          id?: string
          product_id: string
          reason: string
          sale_id?: string | null
          stock_after?: number | null
          venue_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          delta?: number
          id?: string
          product_id?: string
          reason?: string
          sale_id?: string | null
          stock_after?: number | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_payments: {
        Row: {
          amount_ars: number
          covered_from: string | null
          covered_until: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          months: number
          mp_payment_id: string | null
          note: string | null
          raw: Json | null
          status: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          amount_ars?: number
          covered_from?: string | null
          covered_until?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          months?: number
          mp_payment_id?: string | null
          note?: string | null
          raw?: Json | null
          status: string
          venue_id: string
        }
        Update: {
          amount_ars?: number
          covered_from?: string | null
          covered_until?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          months?: number
          mp_payment_id?: string | null
          note?: string | null
          raw?: Json | null
          status?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_teams: {
        Row: {
          category: number | null
          created_at: string
          created_by: string | null
          id: string
          paid_amount: number | null
          paid_at: string | null
          paid_by: string | null
          paid_method: string | null
          phone: string
          player1: string
          player2: string
          removed_at: string | null
          removed_by: string | null
          tournament_id: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          category?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          paid_amount?: number | null
          paid_at?: string | null
          paid_by?: string | null
          paid_method?: string | null
          phone: string
          player1: string
          player2: string
          removed_at?: string | null
          removed_by?: string | null
          tournament_id: string
          venue_id: string
        }
        Update: {
          category?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          paid_amount?: number | null
          paid_at?: string | null
          paid_by?: string | null
          paid_method?: string | null
          phone?: string
          player1?: string
          player2?: string
          removed_at?: string | null
          removed_by?: string | null
          tournament_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_teams_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_teams_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      tournaments: {
        Row: {
          capacity: number
          cat_max: number | null
          cat_min: number | null
          closed: boolean
          created_at: string
          created_by: string | null
          deleted_at: string | null
          end_date: string
          flyer_path: string | null
          id: string
          name: string
          price: number
          rama: string
          sport: string
          start_date: string
          team_size: number | null
          updated_at: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          capacity: number
          cat_max?: number | null
          cat_min?: number | null
          closed?: boolean
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          end_date: string
          flyer_path?: string | null
          id?: string
          name: string
          price?: number
          rama: string
          sport?: string
          start_date: string
          team_size?: number | null
          updated_at?: string
          venue_id: string
        }
        Update: {
          capacity?: number
          cat_max?: number | null
          cat_min?: number | null
          closed?: boolean
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          end_date?: string
          flyer_path?: string | null
          id?: string
          name?: string
          price?: number
          rama?: string
          sport?: string
          start_date?: string
          team_size?: number | null
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournaments_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_invites: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          created_at: string
          email: string
          id: string
          invited_by: string | null
          permissions: string[]
          revoked_at: string | null
          role: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email: string
          id?: string
          invited_by?: string | null
          permissions?: string[]
          revoked_at?: string | null
          role?: string
          venue_id: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email?: string
          id?: string
          invited_by?: string | null
          permissions?: string[]
          revoked_at?: string | null
          role?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_invites_accepted_by_fkey"
            columns: ["accepted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_invites_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_members: {
        Row: {
          added_by: string | null
          created_at: string
          permissions: string[]
          profile_id: string
          role: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          permissions?: string[]
          profile_id: string
          role: string
          venue_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          permissions?: string[]
          profile_id?: string
          role?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_members_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_members_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_subscriptions: {
        Row: {
          cancel_reason: string | null
          cancelled_at: string | null
          contracted_at: string | null
          created_at: string
          grace_ends_at: string | null
          mp_preapproval_id: string | null
          mp_preapproval_status: string | null
          notice_trial_1d_at: string | null
          notice_trial_7d_at: string | null
          paid_until: string
          price_ars: number
          status: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at: string
          trial_started_at: string
          updated_at: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          contracted_at?: string | null
          created_at?: string
          grace_ends_at?: string | null
          mp_preapproval_id?: string | null
          mp_preapproval_status?: string | null
          notice_trial_1d_at?: string | null
          notice_trial_7d_at?: string | null
          paid_until: string
          price_ars?: number
          status?: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at: string
          trial_started_at?: string
          updated_at?: string
          venue_id: string
        }
        Update: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          contracted_at?: string | null
          created_at?: string
          grace_ends_at?: string | null
          mp_preapproval_id?: string | null
          mp_preapproval_status?: string | null
          notice_trial_1d_at?: string | null
          notice_trial_7d_at?: string | null
          paid_until?: string
          price_ars?: number
          status?: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at?: string
          trial_started_at?: string
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_subscriptions_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: true
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venues: {
        Row: {
          address: string
          allow_full_payment: boolean
          allow_pay_at_venue: boolean
          billing_hidden: boolean
          cancel_limit_hours: number
          club_slug: string | null
          cover_path: string | null
          created_at: string
          deposit_required: boolean
          deposit_type: Database["public"]["Enums"]["deposit_type"] | null
          deposit_value: number | null
          extras_payment: string
          id: string
          is_test: boolean
          lat: number
          lng: number
          locality_id: string
          logo_path: string | null
          name: string
          owner_id: string
          payment_alias: string | null
          payment_link: string | null
          phone: string
          refund_policy: Database["public"]["Enums"]["refund_policy"]
          status: Database["public"]["Enums"]["venue_status"]
          status_changed_at: string | null
          status_reason: string | null
          updated_at: string
          whatsapp_template: string | null
        }
        ComputedFields: never
        Insert: {
          address: string
          allow_full_payment?: boolean
          allow_pay_at_venue?: boolean
          billing_hidden?: boolean
          cancel_limit_hours?: number
          club_slug?: string | null
          cover_path?: string | null
          created_at?: string
          deposit_required?: boolean
          deposit_type?: Database["public"]["Enums"]["deposit_type"] | null
          deposit_value?: number | null
          extras_payment?: string
          id?: string
          is_test?: boolean
          lat: number
          lng: number
          locality_id: string
          logo_path?: string | null
          name: string
          owner_id: string
          payment_alias?: string | null
          payment_link?: string | null
          phone: string
          refund_policy?: Database["public"]["Enums"]["refund_policy"]
          status?: Database["public"]["Enums"]["venue_status"]
          status_changed_at?: string | null
          status_reason?: string | null
          updated_at?: string
          whatsapp_template?: string | null
        }
        Update: {
          address?: string
          allow_full_payment?: boolean
          allow_pay_at_venue?: boolean
          billing_hidden?: boolean
          cancel_limit_hours?: number
          club_slug?: string | null
          cover_path?: string | null
          created_at?: string
          deposit_required?: boolean
          deposit_type?: Database["public"]["Enums"]["deposit_type"] | null
          deposit_value?: number | null
          extras_payment?: string
          id?: string
          is_test?: boolean
          lat?: number
          lng?: number
          locality_id?: string
          logo_path?: string | null
          name?: string
          owner_id?: string
          payment_alias?: string | null
          payment_link?: string | null
          phone?: string
          refund_policy?: Database["public"]["Enums"]["refund_policy"]
          status?: Database["public"]["Enums"]["venue_status"]
          status_changed_at?: string | null
          status_reason?: string | null
          updated_at?: string
          whatsapp_template?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "venues_locality_id_fkey"
            columns: ["locality_id"]
            isOneToOne: false
            referencedRelation: "localities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venues_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_events: {
        Row: {
          event_id: string
          id: string
          payload: NonNullable<Json>
          processed_at: string
          provider: string
          received_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string
          provider: string
          received_at?: string
          status?: string
        }
        Update: {
          event_id?: string
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string
          provider?: string
          received_at?: string
          status?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _booking_extras_restore: { Args: { p_booking_id: string | null }; Returns: Json }
      _class_clear_blocks: { Args: { p_class_id: string | null }; Returns: undefined }
      _class_fill_blocks: { Args: { p_class_id: string | null }; Returns: Json }
      _court_price_at: {
        Args: { p_court_id: string | null; p_time: string | null; p_weekday: number | null }
        Returns: number
      }
      _recurring_fill: { Args: { p_id: string | null }; Returns: Json }
      _sale_create: {
        Args: {
          p_booking_id: string | null
          p_items: Json | null
          p_method: string | null
          p_only_app: boolean | null
          p_source: string | null
          p_venue_id: string | null
        }
        Returns: Json
      }
      _subscription_sync_hidden: {
        Args: { p_venue_id: string | null }
        Returns: undefined
      }
      _tournament_add_team: {
        Args: {
          p_category: number | null
          p_created_by: string | null
          p_phone: string | null
          p_player1: string | null
          p_player2: string | null
          p_tournament_id: string | null
        }
        Returns: Json
      }
      _validate_booking_slot: {
        Args: {
          p_court_id: string | null
          p_customer_name: string | null
          p_customer_phone: string | null
          p_end: string | null
          p_start: string | null
          p_venue_id: string | null
        }
        Returns: {
          error_code: string
          norm_name: string
          norm_phone: string
          price_total: number
          r_allow_full: boolean
          r_allow_pay_venue: boolean
          r_dep_type: string
          r_dep_value: number
          r_deposit_required: boolean
        }[]
      }
      accept_my_invites: { Args: Record<PropertyKey, never>; Returns: number }
      auth_role: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["user_role"]
      }
      become_owner: { Args: Record<PropertyKey, never>; Returns: boolean }
      booking_add_extras: {
        Args: { p_booking_id: string | null; p_items: Json | null }
        Returns: Json
      }
      cancel_booking_by_token: {
        Args: { p_cancel_token: string | null }
        Returns: Json
      }
      club_slug_reserved: { Args: { p_slug: string | null }; Returns: boolean }
      confirm_order_payment: {
        Args: {
          p_amount: number | null
          p_booking_id: string | null
          p_mp_order_id: string | null
          p_mp_payment_id: string | null
          p_raw?: Json | null
        }
        Returns: Json
      }
      create_booking: {
        Args: {
          p_court_id: string | null
          p_customer_name: string | null
          p_customer_phone: string | null
          p_end: string | null
          p_start: string | null
          p_venue_id: string | null
        }
        Returns: Json
      }
      create_booking_hold: {
        Args: {
          p_court_id: string | null
          p_customer_name: string | null
          p_customer_phone: string | null
          p_end: string | null
          p_payment_type: string | null
          p_start: string | null
          p_venue_id: string | null
        }
        Returns: Json
      }
      expire_stale_holds: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      get_booking_by_token: { Args: { p_cancel_token: string | null }; Returns: Json }
      get_court_availability: {
        Args: { p_court_id: string | null; p_from: string | null; p_to: string | null }
        Returns: {
          period: unknown
        }[]
      }
      has_venue_perm: {
        Args: { p_perms: string[]; p_venue_id: string }
        Returns: boolean
      }
      is_superadmin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_venue_member: { Args: { p_venue_id: string | null }; Returns: boolean }
      is_venue_owner: { Args: { p_venue_id: string | null }; Returns: boolean }
      link_my_booking: {
        Args: { p_booking_id: string | null; p_cancel_token: string | null }
        Returns: boolean
      }
      my_bookings: {
        Args: Record<PropertyKey, never>
        Returns: {
          cancel_token: string
          court_name: string
          ends_at: string
          id: string
          locality_slug: string
          price_total: number
          sport_slug: string
          starts_at: string
          status: string
          venue_address: string
          venue_id: string
          venue_name: string
        }[]
      }
      normalize_venue_perms: { Args: { p_perms: string[] }; Returns: string[] }
      owner_cancel_subscription: { Args: { p_venue_id: string | null }; Returns: Json }
      owner_withdraw_subscription: {
        Args: { p_venue_id: string | null }
        Returns: Json
      }
      panel_add_team: {
        Args: {
          p_category: number | null
          p_phone: string | null
          p_player1: string | null
          p_player2: string | null
          p_tournament_id: string | null
        }
        Returns: Json
      }
      panel_cancel_booking: {
        Args: { p_booking_id: string | null; p_venue_id: string | null }
        Returns: Json
      }
      panel_class_taken: {
        Args: { p_delta: number | null; p_id: string | null }
        Returns: Json
      }
      panel_class_topup: { Args: { p_venue_id: string | null }; Returns: Json }
      panel_close_tournament: {
        Args: { p_closed: boolean | null; p_id: string | null }
        Returns: Json
      }
      panel_create_block: {
        Args: {
          p_court_id: string | null
          p_end: string | null
          p_note: string | null
          p_start: string | null
          p_venue_id: string | null
        }
        Returns: Json
      }
      panel_create_booking: {
        Args: {
          p_court_id: string | null
          p_customer_name: string | null
          p_customer_phone: string | null
          p_end: string | null
          p_start: string | null
          p_venue_id: string | null
        }
        Returns: Json
      }
      panel_create_recurring: {
        Args: {
          p_court_id: string | null
          p_duration_min: number | null
          p_ends_on?: string | null
          p_name: string | null
          p_phone: string | null
          p_start_time: string | null
          p_starts_on: string | null
          p_venue_id: string | null
          p_weekday: number | null
        }
        Returns: Json
      }
      panel_delete_class: { Args: { p_id: string | null }; Returns: Json }
      panel_delete_product: {
        Args: { p_product_id: string | null; p_venue_id: string | null }
        Returns: Json
      }
      panel_delete_ranking_player: { Args: { p_id: string | null }; Returns: Json }
      panel_delete_tournament: { Args: { p_id: string | null }; Returns: Json }
      panel_end_recurring: {
        Args: { p_from: string; p_id: string }
        Returns: Json
      }
      // 042 local. Regenerar desde staging tras aplicar la migración.
      panel_caja_resumen: {
        Args: { p_venue_id: string; p_desde: string; p_hasta: string }
        Returns: Json
      }
      panel_stock_turnos: {
        Args: { p_venue_id: string }
        Returns: { id: string; inicio: string; cancha: string }[]
      }
      panel_extras_avisos: {
        Args: { p_venue_id: string }
        Returns: { id: string; payload: Json; created_at: string }[]
      }
      panel_extras_listo: {
        Args: { p_venue_id: string; p_id: string }
        Returns: boolean
      }
      panel_invite_member: {
        Args: { p_email: string; p_permissions?: string[]; p_venue_id: string }
        Returns: Json
      }
      panel_mark_no_show: {
        Args: { p_booking_id: string | null; p_venue_id: string | null }
        Returns: Json
      }
      panel_mark_paid: {
        Args: { p_booking_id: string | null; p_method?: string | null; p_venue_id: string | null }
        Returns: Json
      }
      panel_member_names: {
        Args: { p_venue_id: string | null }
        Returns: {
          name: string
          profile_id: string
        }[]
      }
      panel_move_team: {
        Args: {
          p_category: number | null
          p_remove?: boolean | null
          p_target?: string | null
          p_team_id: string | null
        }
        Returns: Json
      }
      panel_recurring_topup: { Args: { p_venue_id: string | null }; Returns: Json }
      panel_remove_member: {
        Args: { p_profile_id: string | null; p_venue_id: string | null }
        Returns: Json
      }
      panel_remove_team: { Args: { p_team_id: string | null }; Returns: Json }
      panel_restore_product: {
        Args: { p_product_id: string | null; p_venue_id: string | null }
        Returns: Json
      }
      panel_revoke_invite: { Args: { p_invite_id: string | null }; Returns: Json }
      panel_save_class: {
        Args: {
          p_capacity: number | null
          p_coach_name: string | null
          p_coach_phone: string | null
          p_court_id: string | null
          p_days: number[] | null
          p_end_time: string | null
          p_id: string | null
          p_name: string | null
          p_price: number | null
          p_start_time: string | null
          p_taken: number | null
          p_venue_id: string | null
        }
        Returns: Json
      }
      panel_save_product: {
        Args: {
          p_keep_photo?: boolean | null
          p_name: string | null
          p_photo_path?: string | null
          p_price: number | null
          p_product_id: string | null
          p_show_in_app: boolean | null
          p_stock: number | null
          p_venue_id: string | null
        }
        Returns: Json
      }
      panel_save_ranking_player: {
        Args: {
          p_category: number | null
          p_id: string | null
          p_name: string | null
          p_points: number | null
          p_rama: string | null
          p_venue_id: string | null
          p_wins: Json | null
        }
        Returns: Json
      }
      panel_save_tournament: {
        Args: {
          p_capacity: number | null
          p_cat_max: number | null
          p_cat_min: number | null
          p_end_date: string | null
          p_flyer_path?: string | null
          p_id: string | null
          p_keep_flyer?: boolean | null
          p_name: string | null
          p_price: number | null
          p_rama: string | null
          p_start_date: string | null
          p_venue_id: string | null
        }
        Returns: Json
      }
      panel_save_tournament_v2: {
        Args: {
          p_capacity: number | null
          p_cat_max: number | null
          p_cat_min: number | null
          p_end_date: string | null
          p_flyer_path?: string | null
          p_id: string | null
          p_keep_flyer?: boolean | null
          p_name: string | null
          p_price: number | null
          p_rama: string | null
          p_sport: string | null
          p_start_date: string | null
          p_team_size: number | null
          p_venue_id: string | null
        }
        Returns: Json
      }
      panel_sell: {
        Args: {
          p_booking_id?: string | null
          p_items: Json | null
          p_method: string | null
          p_venue_id: string | null
        }
        Returns: Json
      }
      panel_set_invite_permissions: {
        Args: { p_invite_id: string; p_permissions: string[] }
        Returns: Json
      }
      panel_set_member_permissions: {
        Args: {
          p_permissions: string[]
          p_profile_id: string
          p_venue_id: string
        }
        Returns: Json
      }
      panel_team: { Args: { p_venue_id: string | null }; Returns: Json }
      panel_team_paid: {
        Args: { p_method?: string | null; p_paid: boolean | null; p_team_id: string | null }
        Returns: Json
      }
      panel_undo_sale: { Args: { p_sale_id: string | null }; Returns: Json }
      purge_rate_limit_hits: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      push_send_cron: { Args: Record<PropertyKey, never>; Returns: undefined }
      rate_limit_hit: {
        Args: {
          p_bucket: string | null
          p_key_hash: string | null
          p_max: number | null
          p_window_seconds: number | null
        }
        Returns: boolean
      }
      refund_retry_cron: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      subscription_mark_refunded: {
        Args: { p_mp_payment_id: string | null; p_raw?: Json | null }
        Returns: Json
      }
      subscription_record_mp_payment: {
        Args: {
          p_amount: number | null
          p_mp_payment_id: string | null
          p_raw?: Json | null
          p_status: string | null
          p_venue_id: string | null
        }
        Returns: Json
      }
      subscription_set_preapproval: {
        Args: {
          p_mp_status: string | null
          p_preapproval_id: string | null
          p_venue_id: string | null
        }
        Returns: Json
      }
      subscription_tick: { Args: Record<PropertyKey, never>; Returns: Json }
      superadmin_set_venue_status: {
        Args: { p_action: string | null; p_reason?: string | null; p_venue_id: string | null }
        Returns: Json
      }
      superadmin_subscription_credit: {
        Args: {
          p_amount?: number | null
          p_kind: string | null
          p_months: number | null
          p_note?: string | null
          p_venue_id: string | null
        }
        Returns: Json
      }
      superadmin_subscription_set_price: {
        Args: { p_price: number | null; p_venue_id: string | null }
        Returns: Json
      }
      superadmin_subscriptions: {
        Args: Record<PropertyKey, never>
        Returns: {
          billing_hidden: boolean
          grace_ends_at: string
          last_payment_at: string
          mp_subscribed: boolean
          paid_until: string
          price_ars: number
          status: string
          trial_ends_at: string
          venue_id: string
        }[]
      }
      superadmin_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      superadmin_venues: {
        Args: { p_status?: string | null }
        Returns: {
          courts_count: number
          created_at: string
          id: string
          locality_name: string
          mp_connected: boolean
          name: string
          owner_email: string
          owner_id: string
          phone: string
          status: string
          status_changed_at: string
          status_reason: string
        }[]
      }
      tournament_register: {
        Args: {
          p_category: number | null
          p_phone: string | null
          p_player1: string | null
          p_player2: string | null
          p_tournament_id: string | null
        }
        Returns: Json
      }
      tournament_spots: {
        Args: { p_ids: string[] | null }
        Returns: {
          taken: number
          tournament_id: string
        }[]
      }
    }
    Enums: {
      booking_kind: "booking" | "block"
      booking_source: "app" | "manual"
      booking_status:
        | "hold"
        | "confirmed"
        | "cancelled"
        | "expired"
        | "completed"
        | "no_show"
      deposit_type: "fixed" | "percent"
      notification_status: "pending" | "sent" | "failed" | "discarded"
      payment_status: "unpaid" | "deposit_paid" | "paid" | "refunded"
      payment_type: "deposit" | "full"
      refund_policy: "full" | "none"
      subscription_status:
        | "trial"
        | "active"
        | "grace"
        | "expired"
        | "cancelled"
      user_role: "owner" | "superadmin" | "player"
      venue_status: "pending" | "approved" | "suspended" | "rejected"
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
      booking_kind: ["booking", "block"],
      booking_source: ["app", "manual"],
      booking_status: [
        "hold",
        "confirmed",
        "cancelled",
        "expired",
        "completed",
        "no_show",
      ],
      deposit_type: ["fixed", "percent"],
      notification_status: ["pending", "sent", "failed", "discarded"],
      payment_status: ["unpaid", "deposit_paid", "paid", "refunded"],
      payment_type: ["deposit", "full"],
      refund_policy: ["full", "none"],
      subscription_status: ["trial", "active", "grace", "expired", "cancelled"],
      user_role: ["owner", "superadmin", "player"],
      venue_status: ["pending", "approved", "suspended", "rejected"],
    },
  },
} as const
