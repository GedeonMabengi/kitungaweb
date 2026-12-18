<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('checkout_operations', function (Blueprint $t) {
            $t->uuid('operation_id')->primary();
            $t->foreignId('organization_id')->constrained();
            $t->foreignId('user_id')->constrained();
            // A null sale is a definitive rejection of a delayed submission.
            $t->foreignId('sale_id')->nullable()->unique()->constrained();
            $t->char('digest', 64)->nullable();
            $t->timestampTz('created_at')->useCurrent();
        });
        Schema::table('sales', function (Blueprint $t) {
            $t->foreignId('cancelled_by')->nullable()->constrained('users');
            $t->timestampTz('cancelled_at')->nullable();
            $t->string('cancellation_reason')->nullable();
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Conserver les preuves de paiement et d’annulation lors du retour applicatif.');
    }
};
